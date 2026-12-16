import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { lastAssistantStreamChunk } from "@deepseek-ai/dsh-llm/assistant-stream";
import z from "@deepseek-ai/schemastery";
import { dshHomePath } from "@deepseek-ai/dsh-home-paths";
import { readFileSync } from "node:fs";
import { writeFileAtomic } from "@deepseek-ai/dsh-atomic-write";
//#region src/accounting.ts
/**
* Token-traffic accounting: a pure fold over durable session events plus the
* rolling counter the host half keeps in memory and persists.
*
* Every counted unit is one *billed model attempt*. A settled attempt reaches
* the log either as `assistant/message` (the assembled message carries its
* usage) or as `assistant/attempt` (a failed, retried, or cancelled attempt
* that committed no surface message yet may still have been billed). The two
* events are mutually exclusive per attempt, so counting both never double
* counts; the `llm/retry-started` boundary that opens the next attempt is the
* only other lifecycle fact this fold would need, and it is not required to
* avoid overlap.
*
* @module dsh-api-meter/src/accounting
*/
/** Model attributed to an attempt whose route the log does not carry. */
const UNATTRIBUTED_MODEL = "(unattributed)";
/** Trailing window the burn rate is measured over. */
const RATE_WINDOW_MS = 6e4;
/** Hard cap on retained rate samples, so a busy host cannot grow the window. */
const RATE_WINDOW_SAMPLES = 4096;
/** A count a provider may legitimately report: a non-negative safe integer. */
function isCount(value) {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
/** Zeroed totals. */
function emptyTotals() {
	return {
		requests: 0,
		inputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		outputTokens: 0,
		reasoningTokens: 0,
		totalTokens: 0
	};
}
/**
* Normalize one provider usage report into disjoint buckets.
* @param usage - provider-reported usage, however malformed.
* @returns the buckets, or undefined when a required count is unusable.
*/
function totalsOf(usage) {
	const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens } = usage;
	if (!isCount(inputTokens) || !isCount(outputTokens)) return void 0;
	for (const optional of [
		cacheReadTokens,
		cacheWriteTokens,
		reasoningTokens
	]) if (optional !== void 0 && !isCount(optional)) return void 0;
	const cacheRead = cacheReadTokens ?? 0;
	const cacheWrite = cacheWriteTokens ?? 0;
	const bucketSum = inputTokens + cacheRead + cacheWrite + outputTokens;
	const reported = usage.totalTokens;
	const totalTokens = isCount(reported) && reported >= bucketSum ? reported : bucketSum;
	if (!Number.isSafeInteger(totalTokens)) return void 0;
	return {
		requests: 1,
		inputTokens,
		cacheReadTokens: cacheRead,
		cacheWriteTokens: cacheWrite,
		outputTokens,
		reasoningTokens: reasoningTokens ?? 0,
		totalTokens
	};
}
/**
* Add one attempt's buckets to a running total.
* @param left - accumulated totals.
* @param right - buckets to add.
* @returns a fresh total.
*/
function addTotals(left, right) {
	return {
		requests: left.requests + right.requests,
		inputTokens: left.inputTokens + right.inputTokens,
		cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
		cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
		outputTokens: left.outputTokens + right.outputTokens,
		reasoningTokens: left.reasoningTokens + right.reasoningTokens,
		totalTokens: left.totalTokens + right.totalTokens
	};
}
/** The usage a compact assistant stream reports last, when any. */
function streamUsage(event) {
	if (event.type !== "assistant/message" && event.type !== "assistant/attempt") return void 0;
	return lastAssistantStreamChunk(event.data.stream, "usage")?.usage;
}
/**
* Distill one durable session event into a billable attempt.
*
* Usage is read from the event payload first and from its embedded stream
* second, mirroring the token meter: the assembled message carries the
* authoritative report when the adapter supplied one, and a stream-only
* report still counts because the request was sent.
* @param event - any session event.
* @param at - observation time in epoch milliseconds.
* @returns the attempt, or undefined for an event that bills nothing.
*/
function attemptOf(event, at) {
	if (event.type === "assistant/message") {
		const usage = event.data.usage ?? streamUsage(event);
		if (usage === void 0) return void 0;
		const { provider, model } = event.data.message.source;
		return {
			at,
			provider,
			model: model.length > 0 ? model : UNATTRIBUTED_MODEL,
			usage
		};
	}
	if (event.type === "assistant/attempt") {
		const usage = streamUsage(event);
		if (usage === void 0) return void 0;
		return {
			at,
			provider: "",
			model: UNATTRIBUTED_MODEL,
			usage
		};
	}
}
/**
* Estimate the cost of per-route totals.
* @param byModel - per-route totals.
* @param prices - configured rules, matched by exact model id.
* @param currency - display currency.
* @returns the estimate, or undefined while no rule is configured.
*/
function estimateCost(byModel, prices, currency) {
	if (prices.length === 0) return void 0;
	const byId = new Map(prices.map((rule) => [rule.model, rule]));
	let amount = 0;
	const unpriced = [];
	for (const entry of byModel) {
		const rule = byId.get(entry.model);
		if (rule === void 0) {
			if (entry.totals.totalTokens > 0) unpriced.push(entry.model);
			continue;
		}
		amount += (entry.totals.inputTokens * rule.input + entry.totals.cacheReadTokens * rule.cacheRead + entry.totals.outputTokens * rule.output) / 1e6;
	}
	return {
		currency,
		amount,
		unpricedModels: unpriced
	};
}
/**
* The rolling token counter.
*
* One instance owns the host plugin's accounting state for the life of the
* plugin: totals, per-route attribution, and the trailing one-minute sample
* window the burn rate reads.
*/
var MeterLedger = class MeterLedger {
	since;
	totals = emptyTotals();
	routes = /* @__PURE__ */ new Map();
	window = [];
	requestCount = 0;
	lastActivityAt;
	/**
	* @param since - epoch milliseconds the counter starts describing.
	*/
	constructor(since) {
		this.since = since;
	}
	/** Count one attempt; malformed usage is ignored rather than throwing. */
	record(attempt) {
		const buckets = totalsOf(attempt.usage);
		if (buckets === void 0) return;
		this.requestCount += 1;
		this.lastActivityAt = attempt.at;
		this.totals = addTotals(this.totals, buckets);
		const key = `${attempt.provider}\u0000${attempt.model}`;
		const route = this.routes.get(key);
		if (route === void 0) this.routes.set(key, {
			provider: attempt.provider,
			model: attempt.model,
			totals: buckets
		});
		else route.totals = addTotals(route.totals, buckets);
		this.window.push({
			at: attempt.at,
			tokens: buckets.totalTokens
		});
		this.trimWindow(attempt.at);
	}
	/** Drop samples outside the rate window and bound the retained count. */
	trimWindow(now) {
		const cutoff = now - RATE_WINDOW_MS;
		let drop = 0;
		while (drop < this.window.length && (this.window[drop]?.at ?? now) < cutoff) drop += 1;
		if (drop > 0) this.window.splice(0, drop);
		if (this.window.length > RATE_WINDOW_SAMPLES) this.window.splice(0, this.window.length - RATE_WINDOW_SAMPLES);
	}
	/** Tokens billed during the trailing minute. */
	rate(now) {
		this.trimWindow(now);
		let tokens = 0;
		for (const sample of this.window) tokens += sample.tokens;
		return tokens;
	}
	/**
	* Render the immutable view consumers read.
	* @param now - epoch milliseconds used for the rate window.
	* @param options - price table, currency, and per-route row cap.
	* @returns the accounting view.
	*/
	snapshot(now, options) {
		const byModel = [...this.routes.values()].map((route) => ({
			provider: route.provider,
			model: route.model,
			totals: route.totals
		})).sort((left, right) => right.totals.totalTokens - left.totals.totalTokens || left.model.localeCompare(right.model)).slice(0, options.byModelLimit);
		const cost = estimateCost(byModel, options.prices, options.currency);
		return {
			requests: this.requestCount,
			since: this.since,
			...this.lastActivityAt === void 0 ? {} : { lastActivityAt: this.lastActivityAt },
			totals: this.totals,
			byModel,
			tokensPerMinute: this.rate(now),
			...cost === void 0 ? {} : { cost }
		};
	}
	/** The persistable projection of this counter. */
	toPersisted() {
		return {
			version: 1,
			since: this.since,
			...this.lastActivityAt === void 0 ? {} : { lastActivityAt: this.lastActivityAt },
			totals: this.totals,
			byModel: [...this.routes.values()].map((route) => ({
				provider: route.provider,
				model: route.model,
				totals: route.totals
			}))
		};
	}
	/**
	* Restore a counter from persisted JSON.
	*
	* A foreign, truncated, or older file is ignored rather than fatal: the
	* plugin must start counting even when its own cache is unusable.
	* @param value - parsed JSON, however malformed.
	* @param fallbackSince - epoch milliseconds used when the file omits a start.
	* @returns the restored counter, or undefined when nothing could be restored.
	*/
	static restore(value, fallbackSince) {
		if (typeof value !== "object" || value === null) return void 0;
		const record = value;
		const totals = readTotals(record["totals"]);
		if (totals === void 0) return void 0;
		const ledger = new MeterLedger(isCount(record["since"]) ? record["since"] : fallbackSince);
		ledger.totals = totals;
		ledger.requestCount = totals.requests;
		const lastActivityAt = record["lastActivityAt"];
		if (isCount(lastActivityAt)) ledger.lastActivityAt = lastActivityAt;
		const byModel = record["byModel"];
		if (Array.isArray(byModel)) for (const entry of byModel) {
			if (typeof entry !== "object" || entry === null) continue;
			const candidate = entry;
			const routeTotals = readTotals(candidate["totals"]);
			const provider = candidate["provider"];
			const model = candidate["model"];
			if (routeTotals === void 0 || typeof provider !== "string" || typeof model !== "string") continue;
			ledger.routes.set(`${provider}\u0000${model}`, {
				provider,
				model,
				totals: routeTotals
			});
		}
		return ledger;
	}
};
/** Read one totals record from persisted JSON, or undefined when malformed. */
function readTotals(value) {
	if (typeof value !== "object" || value === null) return void 0;
	const record = value;
	const buckets = [];
	for (const key of [
		"requests",
		"inputTokens",
		"cacheReadTokens",
		"cacheWriteTokens",
		"outputTokens",
		"reasoningTokens",
		"totalTokens"
	]) {
		const field = record[key];
		if (!isCount(field)) return void 0;
		buckets.push(field);
	}
	const [requests, inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, reasoningTokens, totalTokens] = buckets;
	if (requests === void 0 || inputTokens === void 0 || cacheReadTokens === void 0 || cacheWriteTokens === void 0 || outputTokens === void 0 || reasoningTokens === void 0 || totalTokens === void 0) return void 0;
	return {
		requests,
		inputTokens,
		cacheReadTokens,
		cacheWriteTokens,
		outputTokens,
		reasoningTokens,
		totalTokens
	};
}
//#endregion
//#region src/balance.ts
/** Largest balance body this client will read. */
const MAX_BODY_BYTES = 64 * 1024;
/** Longest failure text kept for display. */
const MAX_MESSAGE_LENGTH = 300;
/**
* Join the endpoint path onto the API root without dropping a root prefix.
* @param baseURL - provider API root.
* @param path - endpoint path beginning with `/`.
* @returns the absolute request URL.
*/
function balanceUrl(baseURL, path) {
	return `${baseURL.replace(/\/+$/u, "")}${path.startsWith("/") ? path : `/${path}`}`;
}
/** Shorten an arbitrary failure text for display. */
function shorten(text) {
	const trimmed = text.trim().replace(/\s+/gu, " ");
	return trimmed.length > MAX_MESSAGE_LENGTH ? `${trimmed.slice(0, MAX_MESSAGE_LENGTH)}…` : trimmed;
}
/** Read one provider value as the decimal string the API documents. */
function lineOf(value) {
	if (typeof value === "string") return value;
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
}
/**
* Decode the documented `{ is_available, balance_infos }` payload.
* @param payload - parsed JSON, however malformed.
* @returns the decoded lines, or a message naming what was wrong.
*/
function decodeBalance(payload) {
	if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return {
		ok: false,
		message: "balance response is not a JSON object"
	};
	const record = payload;
	const infos = record["balance_infos"];
	if (!Array.isArray(infos) || infos.length === 0) return {
		ok: false,
		message: "balance response carries no balance_infos"
	};
	const lines = [];
	for (const entry of infos) {
		if (typeof entry !== "object" || entry === null) return {
			ok: false,
			message: "balance_infos entry is not an object"
		};
		const info = entry;
		const total = lineOf(info["total_balance"]);
		if (total === void 0) return {
			ok: false,
			message: "balance_infos entry has no total_balance"
		};
		lines.push({
			currency: typeof info["currency"] === "string" ? info["currency"] : "?",
			total,
			granted: lineOf(info["granted_balance"]) ?? "0",
			toppedUp: lineOf(info["topped_up_balance"]) ?? "0"
		});
	}
	return {
		ok: true,
		isAvailable: record["is_available"] !== false,
		lines
	};
}
/**
* Read the provider balance once.
*
* Every failure is a value, never a throw: the panel renders the last known
* balance beside the failure instead of losing both.
* @param query - endpoint, credential, and deadline.
* @returns the balance view for this read.
*/
async function fetchBalance(query) {
	const doFetch = query.fetchImpl ?? globalThis.fetch;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(/* @__PURE__ */ new Error("timeout")), query.timeoutMs);
	const forward = () => controller.abort(query.signal?.reason);
	if (query.signal !== void 0) if (query.signal.aborted) forward();
	else query.signal.addEventListener("abort", forward, { once: true });
	const fetchedAt = Date.now();
	try {
		const response = await doFetch(balanceUrl(query.baseURL, query.path), {
			method: "GET",
			headers: {
				accept: "application/json",
				authorization: `Bearer ${query.apiKey}`
			},
			signal: controller.signal
		});
		const body = await response.text();
		if (!response.ok) {
			const detail = body.length > 0 && body.length <= MAX_BODY_BYTES ? `: ${shorten(body)}` : "";
			return {
				state: "error",
				message: `provider returned HTTP ${String(response.status)}${detail}`,
				fetchedAt
			};
		}
		if (body.length > MAX_BODY_BYTES) return {
			state: "error",
			message: "balance response is larger than the accepted bound",
			fetchedAt
		};
		let payload;
		try {
			payload = JSON.parse(body);
		} catch {
			return {
				state: "error",
				message: "balance response is not valid JSON",
				fetchedAt
			};
		}
		const decoded = decodeBalance(payload);
		if (!decoded.ok) return {
			state: "error",
			message: decoded.message,
			fetchedAt
		};
		return {
			state: "ok",
			isAvailable: decoded.isAvailable,
			lines: decoded.lines,
			fetchedAt
		};
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		return {
			state: "error",
			message: shorten(reason.length > 0 ? reason : "balance request failed"),
			fetchedAt
		};
	} finally {
		clearTimeout(timer);
		query.signal?.removeEventListener("abort", forward);
	}
}
//#endregion
//#region src/config.ts
/**
* Plugin configuration: the schemastery schema the Loader validates against,
* plus the explicit resolve step that re-judges every default and bound (a
* programmatic composition can reach `apply` without schema normalization).
*
* @module dsh-api-meter/src/config
*/
/** Environment variable naming the provider key by default. */
const DEFAULT_API_KEY_ENV = "DEEPSEEK_API_KEY";
/** Public DeepSeek API root, whose balances are reported in CNY. */
const DEFAULT_BASE_URL = "https://api.deepseek.com";
/** DeepSeek's account-balance endpoint, relative to the API root. */
const DEFAULT_BALANCE_PATH = "/user/balance";
const MINUTE_MS = 6e4;
const MAX_POLL_MS = 1440 * MINUTE_MS;
const priceRule = z.object({
	model: z.string().required(),
	input: z.number().min(0).required(),
	cacheRead: z.number().min(0).default(0),
	output: z.number().min(0).required()
});
/** Schemastery schema exported for Loader validation. */
const Config = z.object({
	apiKeyEnv: z.string().role("credential-ref").default(DEFAULT_API_KEY_ENV),
	baseURL: z.string().default(DEFAULT_BASE_URL),
	balancePath: z.string().default(DEFAULT_BALANCE_PATH),
	balancePollMs: z.number().step(1).min(1e3).max(MAX_POLL_MS).default(MINUTE_MS),
	balanceTimeoutMs: z.number().step(1).min(100).max(MINUTE_MS).default(1e4),
	persistPath: z.string().default(dshHomePath("api-meter", "usage.json")),
	persistDebounceMs: z.number().step(1).min(0).max(MINUTE_MS).default(2e3),
	reportLocale: z.union(["zh", "en"]).default("zh"),
	lowBalanceThreshold: z.number().min(0).default(0),
	logIntervalMs: z.number().step(1).min(0).max(MAX_POLL_MS).default(0),
	currency: z.string().default("CNY"),
	byModelLimit: z.number().step(1).min(1).max(50).default(8),
	prices: z.array(priceRule).default([])
});
const CREDENTIAL_REF = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Fail loud on a value the schema would have rejected. */
function requireInteger(value, name, min, max) {
	if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`api-meter: ${name} must be an integer from ${String(min)} through ${String(max)}`);
	return value;
}
/**
* Resolve raw plugin config into validated facts.
* @param config - raw config from the Loader or a programmatic composition.
* @returns every field, with defaults applied.
* @throws {Error} naming the first field that cannot be used.
*/
function resolveConfig(config = {}) {
	const apiKeyEnv = config.apiKeyEnv ?? "DEEPSEEK_API_KEY";
	if (!CREDENTIAL_REF.test(apiKeyEnv)) throw new Error(`api-meter: apiKeyEnv "${apiKeyEnv}" is not a POSIX environment-variable name`);
	const baseURL = config.baseURL ?? "https://api.deepseek.com";
	const parsedBase = (() => {
		try {
			return new URL(baseURL);
		} catch {
			throw new Error(`api-meter: baseURL "${baseURL}" is not an absolute URL`);
		}
	})();
	if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") throw new Error(`api-meter: baseURL "${baseURL}" must use http or https`);
	const balancePath = config.balancePath ?? "/user/balance";
	if (!balancePath.startsWith("/") || balancePath.includes("?") || balancePath.includes("#")) throw new Error(`api-meter: balancePath "${balancePath}" must be a path beginning with "/" and carry no query or fragment`);
	const persistPath = config.persistPath ?? dshHomePath("api-meter", "usage.json");
	if (persistPath.trim().length === 0) throw new Error("api-meter: persistPath must not be empty");
	const reportLocale = config.reportLocale ?? "zh";
	if (reportLocale !== "zh" && reportLocale !== "en") throw new Error("api-meter: reportLocale must be \"zh\" or \"en\"");
	const currency = config.currency ?? "CNY";
	if (currency.trim().length === 0) throw new Error("api-meter: currency must not be empty");
	const lowBalanceThreshold = config.lowBalanceThreshold ?? 0;
	if (!Number.isFinite(lowBalanceThreshold) || lowBalanceThreshold < 0) throw new Error("api-meter: lowBalanceThreshold must be a non-negative number");
	const prices = config.prices ?? [];
	for (const rule of prices) {
		if (rule.model.trim().length === 0) throw new Error("api-meter: every price rule needs a model id");
		for (const [bucket, amount] of Object.entries({
			input: rule.input,
			cacheRead: rule.cacheRead ?? 0,
			output: rule.output
		})) if (!Number.isFinite(amount) || amount < 0) throw new Error(`api-meter: price rule "${rule.model}" has a negative or non-finite ${bucket}`);
	}
	return {
		apiKeyEnv,
		baseURL,
		balancePath,
		balancePollMs: requireInteger(config.balancePollMs ?? MINUTE_MS, "balancePollMs", 1e3, MAX_POLL_MS),
		balanceTimeoutMs: requireInteger(config.balanceTimeoutMs ?? 1e4, "balanceTimeoutMs", 100, MINUTE_MS),
		persistPath,
		persistDebounceMs: requireInteger(config.persistDebounceMs ?? 2e3, "persistDebounceMs", 0, MINUTE_MS),
		reportLocale,
		lowBalanceThreshold,
		logIntervalMs: requireInteger(config.logIntervalMs ?? 0, "logIntervalMs", 0, MAX_POLL_MS),
		currency,
		byModelLimit: requireInteger(config.byModelLimit ?? 8, "byModelLimit", 1, 50),
		prices: prices.map((rule) => ({
			...rule,
			cacheRead: rule.cacheRead ?? 0
		}))
	};
}
//#endregion
//#region src/ledger-store.ts
/**
* Rolling-counter persistence: one small JSON file the plugin rewrites on a
* debounce, so a restart continues the traffic totals instead of losing them.
*
* @module dsh-api-meter/src/ledger-store
*/
/** Permission bits for the counter file and its directory (user-private data). */
const FILE_MODE = 384;
const DIR_MODE = 448;
/**
* Debounced writer for one counter file.
*
* Writes are best-effort: a failure is reported to the caller's logger and
* never breaks accounting, because the in-memory counter stays authoritative
* for the running process.
*/
var LedgerStore = class {
	path;
	debounceMs;
	onFailure;
	timer;
	pending;
	/**
	* @param path - absolute counter file path.
	* @param debounceMs - delay before a change reaches disk; `0` writes immediately.
	* @param onFailure - receives any write failure's message.
	*/
	constructor(path, debounceMs, onFailure) {
		this.path = path;
		this.debounceMs = debounceMs;
		this.onFailure = onFailure;
	}
	/**
	* Read the counter file once at startup.
	* @param now - epoch milliseconds used when the file carries no start.
	* @returns the restored counter, or a fresh one when the file is absent or unusable.
	*/
	load(now) {
		try {
			const raw = readFileSync(this.path, "utf8");
			const restored = MeterLedger.restore(JSON.parse(raw), now);
			if (restored !== void 0) return restored;
			this.onFailure(`ignoring an unusable counter file at ${this.path}`);
		} catch (error) {
			if (error.code !== "ENOENT") {
				const reason = error instanceof Error ? error.message : String(error);
				this.onFailure(`reading the counter file failed: ${reason}`);
			}
		}
		return new MeterLedger(now);
	}
	/** Queue the newest counter state; the last value within the debounce wins. */
	schedule(state) {
		this.pending = state;
		if (this.timer !== void 0) return;
		if (this.debounceMs === 0) {
			this.write();
			return;
		}
		this.timer = setTimeout(() => {
			this.timer = void 0;
			this.write();
		}, this.debounceMs);
	}
	/** Write and clear the queued state, reporting failures instead of throwing. */
	write() {
		const state = this.pending;
		this.pending = void 0;
		if (state === void 0) return;
		writeFileAtomic(this.path, `${JSON.stringify(state, void 0, 2)}\n`, {
			mode: FILE_MODE,
			dirMode: DIR_MODE
		}).catch((error) => {
			const reason = error instanceof Error ? error.message : String(error);
			this.onFailure(`writing the counter file failed: ${reason}`);
		});
	}
	/**
	* Write whatever is still queued and stop the debounce timer.
	* @param state - the newest counter state to persist before unloading.
	*/
	flush(state) {
		if (this.timer !== void 0) {
			clearTimeout(this.timer);
			this.timer = void 0;
		}
		this.pending = state;
		this.write();
	}
};
//#endregion
//#region src/report.ts
const COPY = {
	zh: {
		title: "DSH API 用量",
		since: "统计起点",
		requests: "请求数",
		rate: "最近一分钟",
		input: "输入(未缓存)",
		cacheRead: "缓存命中",
		cacheWrite: "缓存写入",
		output: "输出",
		reasoning: "其中推理",
		total: "合计",
		cost: "预估费用",
		unpriced: "未定价模型",
		byModel: "按模型",
		none: "(无)",
		balance: "账户余额",
		balancePending: "尚未读取",
		balanceUnconfigured: "未配置凭据",
		balanceError: "读取失败",
		balanceUnavailable: "账户当前不可用",
		balanceTotal: "总额",
		balanceGranted: "赠送",
		balanceToppedUp: "充值",
		lastActivity: "最近活动"
	},
	en: {
		title: "DSH API usage",
		since: "Counting since",
		requests: "Requests",
		rate: "Last minute",
		input: "Input (uncached)",
		cacheRead: "Cache read",
		cacheWrite: "Cache write",
		output: "Output",
		reasoning: "reasoning",
		total: "Total",
		cost: "Estimated cost",
		unpriced: "Unpriced models",
		byModel: "By model",
		none: "(none)",
		balance: "Account balance",
		balancePending: "not read yet",
		balanceUnconfigured: "credential unconfigured",
		balanceError: "read failed",
		balanceUnavailable: "account unavailable",
		balanceTotal: "total",
		balanceGranted: "granted",
		balanceToppedUp: "topped up",
		lastActivity: "Last activity"
	}
};
/**
* Render a token count compactly (`1.2M`, `12.3k`, `847`).
* @param value - token count.
* @returns the compact form.
*/
function formatTokens(value) {
	if (!Number.isFinite(value)) return "—";
	const magnitude = Math.abs(value);
	if (magnitude >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
	if (magnitude >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
	if (magnitude >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
	return String(Math.round(value));
}
/** Group an exact integer for the detail lines. */
function formatCount(value) {
	return Number.isFinite(value) ? Math.round(value).toLocaleString("en-US") : "—";
}
/** Local wall-clock rendering of one instant. */
function instant(at, locale) {
	return new Date(at).toLocaleString(locale === "zh" ? "zh-CN" : "en-US");
}
/** One `label: value` line, padded so the values align. */
function row(label, value, width) {
	return `  ${label.padEnd(width)}  ${value}`;
}
/** The bucket lines shared by the whole-status and per-model sections. */
function bucketRows(copy, totals, width) {
	const rows = [
		row(copy.input, formatCount(totals.inputTokens), width),
		row(copy.cacheRead, formatCount(totals.cacheReadTokens), width),
		row(copy.cacheWrite, formatCount(totals.cacheWriteTokens), width),
		row(copy.output, formatCount(totals.outputTokens), width)
	];
	if (totals.reasoningTokens > 0) rows.push(row(copy.reasoning, formatCount(totals.reasoningTokens), width));
	rows.push(row(copy.total, formatCount(totals.totalTokens), width));
	return rows;
}
/** The balance section: current lines, or the reason they are missing. */
function balanceSection(copy, locale, balance, width) {
	if (balance.state === "pending") return [row(copy.balance, copy.balancePending, width)];
	if (balance.state === "unconfigured") return [row(copy.balance, `${copy.balanceUnconfigured}: ${balance.message}`, width)];
	if (balance.state === "error") return [row(copy.balance, copy.balanceError, width), `    ${balance.message}`];
	const rows = [row(copy.balance, instant(balance.fetchedAt, locale), width)];
	if (!balance.isAvailable) rows.push(`    ${copy.balanceUnavailable}`);
	for (const line of balance.lines) rows.push(`    ${line.currency}: ${copy.balanceTotal} ${line.total} (${copy.balanceGranted} ${line.granted} / ${copy.balanceToppedUp} ${line.toppedUp})`);
	return rows;
}
/**
* Render one status snapshot as plain text.
* @param status - the payload the host route serves.
* @param locale - report language.
* @returns a multi-line report, ending without a trailing newline.
*/
function formatMeterReport(status, locale) {
	const copy = COPY[locale];
	const { accounting, balance } = status;
	const width = 14;
	const lines = [
		copy.title,
		row(copy.since, instant(accounting.since, locale), width),
		row(copy.requests, formatCount(accounting.requests), width),
		row(copy.rate, `${formatTokens(accounting.tokensPerMinute)} tok/min`, width),
		"",
		...bucketRows(copy, accounting.totals, width)
	];
	if (accounting.lastActivityAt !== void 0) lines.push(row(copy.lastActivity, instant(accounting.lastActivityAt, locale), width));
	if (accounting.cost !== void 0) {
		const amount = accounting.cost.amount.toLocaleString("en-US", {
			minimumFractionDigits: 2,
			maximumFractionDigits: 4
		});
		lines.push(row(copy.cost, `${amount} ${accounting.cost.currency}`, width));
		if (accounting.cost.unpricedModels.length > 0) lines.push(row(copy.unpriced, accounting.cost.unpricedModels.join(", "), width));
	}
	lines.push("", copy.byModel);
	if (accounting.byModel.length === 0) lines.push(`  ${copy.none}`);
	else for (const entry of accounting.byModel) {
		const route = entry.provider.length > 0 ? `${entry.model} (${entry.provider})` : entry.model;
		lines.push(`  ${route}`);
		lines.push(`    ${copy.input} ${formatTokens(entry.totals.inputTokens)} · ${copy.cacheRead} ${formatTokens(entry.totals.cacheReadTokens)} · ${copy.output} ${formatTokens(entry.totals.outputTokens)} · ${copy.total} ${formatTokens(entry.totals.totalTokens)}`);
	}
	lines.push("", ...balanceSection(copy, locale, balance, width));
	return lines.join("\n");
}
/** The single console line the periodic logger prints. */
function formatMeterLine(status) {
	const { accounting, balance } = status;
	const balanceText = balance.state === "ok" ? balance.lines.map((line) => `${line.currency} ${line.total}`).join(" ") || "n/a" : balance.state === "pending" ? "pending" : balance.state;
	return `[api-meter] requests=${String(accounting.requests)} tokens=${formatTokens(accounting.totals.totalTokens)} rate=${formatTokens(accounting.tokensPerMinute)}/min balance=${balanceText}`;
}
//#endregion
//#region src/shared.ts
/**
* Wire contract shared by the host and browser halves of `dsh-api-meter`.
*
* Both halves import this module directly, so each build inlines one copy.
* Nothing here may carry a runtime singleton, a Cordis service, or a Node
* builtin: this file is data shapes plus one route constant.
*
* @module dsh-api-meter/src/shared
*/
/**
* Exact pathname of the host status route.
*
* It lives on the composition's shared `/api` channel, so the connection
* carrier applies its Host/Origin fence and browser-session authentication
* before the plugin's handler runs — the plugin never touches trust itself.
* The path is a cross-half contract (the browser half fetches exactly this),
* which is why it is not a configuration field.
*/
const DEFAULT_STATUS_ROUTE = "/api/api-meter.status";
//#endregion
//#region src/index.ts
/** Cordis function-plugin name. */
const name = "api-meter";
/** The composition's connection service; valid only where `inject` declared it. */
function connectionOf(ctx) {
	return Reflect.get(ctx, "connection");
}
/** Wait between two low-balance warnings for the same figure. */
const LOW_BALANCE_COOLDOWN_MS = 30 * 6e4;
/** Largest status body served; the payload's shape is small and fixed. */
const MAX_STATUS_BYTES = 64 * 1024;
/** The `api_meter` tool's argument schema. */
const TOOL_PARAMETERS = {
	type: "object",
	properties: { refresh: {
		type: "boolean",
		description: "Read the provider balance again before reporting."
	} },
	required: [],
	additionalProperties: false
};
/** The `api_meter` tool's canonical output schema. */
const TOOL_OUTPUT = {
	type: "object",
	properties: { text: {
		type: "string",
		description: "Rendered usage and balance report."
	} },
	required: ["text"],
	additionalProperties: false
};
/** Balance state plus the read loop behind it. */
var BalanceMonitor = class {
	readKey;
	options;
	view = { state: "pending" };
	inFlight;
	timer;
	warnedAt;
	warnedAmount;
	/**
	* @param readKey - resolves the provider credential, or undefined while unconfigured.
	* @param options - polling cadence, endpoint, and warning threshold.
	*/
	constructor(readKey, options) {
		this.readKey = readKey;
		this.options = options;
	}
	/** The latest read's outcome. */
	snapshot() {
		return this.view;
	}
	/** Start polling: one immediate read, then the configured cadence. */
	start() {
		if (this.timer !== void 0) return;
		this.refresh();
		this.timer = setInterval(() => {
			this.refresh();
		}, this.options.pollMs);
	}
	/** Stop polling. */
	stop() {
		if (this.timer === void 0) return;
		clearInterval(this.timer);
		this.timer = void 0;
	}
	/** Run one read, joining a read already in flight. */
	refresh() {
		this.inFlight ??= this.run().finally(() => {
			this.inFlight = void 0;
		});
		return this.inFlight;
	}
	async run() {
		if (this.options.signal.aborted) return;
		const apiKey = await this.readKey();
		if (apiKey === void 0) {
			this.view = {
				state: "unconfigured",
				message: "the provider credential is not configured"
			};
			return;
		}
		const view = await fetchBalance({
			baseURL: this.options.baseURL,
			path: this.options.balancePath,
			apiKey,
			timeoutMs: this.options.timeoutMs,
			signal: this.options.signal
		});
		this.view = view;
		if (view.state === "ok") this.checkLowBalance(view);
	}
	/** Warn once per cooldown while the reported total sits below the threshold. */
	checkLowBalance(view) {
		const threshold = this.options.lowBalanceThreshold;
		if (threshold <= 0) return;
		for (const line of view.lines) {
			const amount = Number.parseFloat(line.total);
			if (!Number.isFinite(amount) || amount >= threshold) continue;
			const now = Date.now();
			if (this.warnedAmount === amount && this.warnedAt !== void 0 && now - this.warnedAt < LOW_BALANCE_COOLDOWN_MS) return;
			this.warnedAt = now;
			this.warnedAmount = amount;
			this.options.warn(`balance is low: ${line.total} ${line.currency} (threshold ${String(threshold)})`);
			return;
		}
	}
};
/**
* Mount the monitor.
* @param ctx - the plugin's context.
* @param config - optional configuration; every field has a default.
*/
function apply(ctx, config = {}) {
	const resolved = resolveConfig(config);
	const warn = (message) => {
		console.warn(`[api-meter] ${message}`);
	};
	const store = new LedgerStore(resolved.persistPath, resolved.persistDebounceMs, warn);
	const startedAt = Date.now();
	const ledger = store.load(startedAt);
	const lifetime = new AbortController();
	/** Resolver replaced by the `credentials` injection; absent service reads as unconfigured. */
	let readKey = async () => void 0;
	const monitor = new BalanceMonitor(() => readKey(), {
		baseURL: resolved.baseURL,
		balancePath: resolved.balancePath,
		pollMs: resolved.balancePollMs,
		timeoutMs: resolved.balanceTimeoutMs,
		lowBalanceThreshold: resolved.lowBalanceThreshold,
		signal: lifetime.signal,
		warn
	});
	/** The current status payload; every surface renders this exact object graph. */
	const status = () => ({
		generatedAt: Date.now(),
		route: DEFAULT_STATUS_ROUTE,
		accounting: ledger.snapshot(Date.now(), {
			prices: resolved.prices,
			currency: resolved.currency,
			byModelLimit: resolved.byModelLimit
		}),
		balance: monitor.snapshot()
	});
	ctx.on("session/event", (_session, event) => {
		const attempt = attemptOf(event, Date.now());
		if (attempt === void 0) return;
		ledger.record(attempt);
		store.schedule(ledger.toPersisted());
	});
	store.schedule(ledger.toPersisted());
	ctx.inject(["credentials"], (child) => {
		child.effect(() => {
			readKey = async () => (await child.credentials.resolve(credentialRef(resolved.apiKeyEnv)))?.value;
			monitor.start();
			return () => {
				readKey = async () => void 0;
				monitor.stop();
			};
		}, "api-meter: balance polling");
	});
	ctx.inject(["connection"], (child) => {
		child.effect(() => connectionOf(child).fetch.register({
			path: DEFAULT_STATUS_ROUTE,
			methods: ["GET", "POST"],
			requestBody: "buffered",
			fetch: async (request) => {
				try {
					if (request.method === "POST") await monitor.refresh();
					else if (monitor.snapshot().state === "pending") monitor.refresh();
					const body = JSON.stringify(status());
					if (body.length > MAX_STATUS_BYTES) return new Response("status payload exceeds the accepted bound", { status: 500 });
					return new Response(body, {
						status: 200,
						headers: {
							"content-type": "application/json; charset=utf-8",
							"cache-control": "no-store"
						}
					});
				} catch (error) {
					const reason = error instanceof Error ? error.message : String(error);
					console.warn(`[api-meter] status request failed: ${reason}`);
					return new Response(`api-meter status failed: ${reason}`, { status: 500 });
				}
			}
		}), `api-meter: ${DEFAULT_STATUS_ROUTE}`);
	});
	ctx.inject(["tools"], (child) => {
		const tool = {
			name: "api_meter",
			description: "Report local API token traffic and the provider account balance. Read-only; the numbers come from this machine's own accounting and the provider balance endpoint.",
			parameters: TOOL_PARAMETERS,
			output: {
				schema: TOOL_OUTPUT,
				render: (_args, value) => [{
					type: "text",
					text: String(value.text ?? "")
				}]
			},
			execute: async (args) => {
				if (args.refresh === true) await monitor.refresh();
				return { text: formatMeterReport(status(), resolved.reportLocale) };
			}
		};
		child.effect(() => child.tools.register(tool), "api-meter: api_meter tool");
	});
	ctx.inject(["commands"], (child) => {
		child.effect(() => child.commands.register({
			name: "usage",
			description: "Show local API token traffic and the provider account balance.",
			handler: () => ({
				kind: "success",
				text: formatMeterReport(status(), resolved.reportLocale)
			})
		}), "api-meter: /usage command");
	});
	if (resolved.logIntervalMs > 0) ctx.effect(() => {
		const timer = setInterval(() => {
			console.log(formatMeterLine(status()));
		}, resolved.logIntervalMs);
		return () => {
			clearInterval(timer);
		};
	}, "api-meter: periodic status");
	ctx.effect(() => () => {
		lifetime.abort();
		store.flush(ledger.toPersisted());
	}, "api-meter: teardown");
	console.log(`[api-meter] monitoring: route=${DEFAULT_STATUS_ROUTE} counters=${resolved.persistPath} credential=${resolved.apiKeyEnv} balance=${resolved.baseURL}${resolved.balancePath}`);
}
//#endregion
export { Config, DEFAULT_STATUS_ROUTE, apply, name };
