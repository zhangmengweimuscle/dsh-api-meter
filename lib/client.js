window.__ModuleLoader__.load({
	id: "dsh-api-meter",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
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
		//#region src/report.ts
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
		//#endregion
		//#region src/client/icons.tsx
		/** API prompt glyph used by the sidebar trigger. */
		function IconApiOutlineRegular({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1,
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					vectorEffect: "non-scaling-stroke",
					d: "M2 3L7 8L2 13"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					vectorEffect: "non-scaling-stroke",
					d: "M9 13H14"
				})]
			});
		}
		/** Circular refresh glyph used by the panel's balance refresh action. */
		function IconRefreshOutlineRegular({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1,
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					vectorEffect: "non-scaling-stroke",
					d: "M14.5 8a6.5 6.5 0 1 1-1.9-4.6L14.5 5.1"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					vectorEffect: "non-scaling-stroke",
					d: "M14.5 1.5v3.6h-3.6"
				})]
			});
		}
		//#endregion
		//#region src/client/styles.ts
		/**
		* Plugin-owned stylesheet. The browser half injects one `<style>` tag for the
		* life of the plugin, so class names carry the plugin prefix instead of a
		* hashed CSS-module scope.
		*
		* The tag is marked with the plugin's own attribute rather than `data-plugin`:
		* since DSH 0.2.x `data-plugin` attributes the module system's slot anchors and
		* stylesheet ownership, which this hand-written sheet is not part of.
		*
		* @module dsh-api-meter/src/client/styles
		*/
		const PREFIX = "dsh-api-meter";
		/** Attribute marking the plugin's own stylesheet tag. */
		const STYLE_ATTRIBUTE = "data-api-meter-style";
		/** Injected tag's marker value. */
		const STYLE_PLUGIN_ID = PREFIX;
		/** Root class of the sidebar action. */
		const LAYER_CLASS = `${PREFIX}-layer`;
		/** Root class modifier for the collapsed rail. */
		const RAIL_CLASS = `${PREFIX}-is-rail`;
		/** Trigger button class. */
		const BADGE_CLASS = `${PREFIX}-badge`;
		/** Trigger label span class. */
		const BADGE_LABEL_CLASS = `${PREFIX}-badge-label`;
		/** Trigger figure span class. */
		const BADGE_COUNT_CLASS = `${PREFIX}-badge-count`;
		/** Popover surface class. */
		const PANEL_CLASS = `${PREFIX}-panel`;
		/** Popover header class. */
		const HEADER_CLASS = `${PREFIX}-header`;
		/** Popover title class. */
		const TITLE_CLASS = `${PREFIX}-title`;
		/** Header icon-button class. */
		const ICON_BUTTON_CLASS = `${PREFIX}-icon-button`;
		/** Scrolling body class. */
		const BODY_CLASS = `${PREFIX}-body`;
		/** Section wrapper class. */
		const SECTION_CLASS = `${PREFIX}-section`;
		/** Section heading class. */
		const SECTION_TITLE_CLASS = `${PREFIX}-section-title`;
		/** One label/value line. */
		const ROW_CLASS = `${PREFIX}-row`;
		/** Line value class. */
		const VALUE_CLASS = `${PREFIX}-value`;
		/** Per-model card class. */
		const MODEL_CLASS = `${PREFIX}-model`;
		/** Per-model card heading class. */
		const MODEL_HEAD_CLASS = `${PREFIX}-model-head`;
		/** Per-model bucket line class. */
		const MODEL_LINE_CLASS = `${PREFIX}-model-line`;
		/** Muted informational line class. */
		const NOTE_CLASS = `${PREFIX}-note`;
		/** Failure line class. */
		const ERROR_CLASS = `${PREFIX}-error`;
		const CSS = `
.${LAYER_CLASS} {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  width: 100%;
  height: 42px;
  margin: 8px 0 0;
}
.${LAYER_CLASS}.${RAIL_CLASS} {
  width: 36px;
  height: 36px;
  margin: 0;
}
.${BADGE_CLASS} {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: calc(100% + 4px);
  height: 42px;
  margin: 0 -2px;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
  overflow: hidden;
}
.${BADGE_CLASS}:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.${RAIL_CLASS} .${BADGE_CLASS} {
  justify-content: center;
  gap: 0;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
  corner-shape: round;
}
.${BADGE_LABEL_CLASS} {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.${BADGE_COUNT_CLASS} {
  flex: none;
  margin-left: auto;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
/* Fixed so the sidebar's overflow clip cannot cut the popover; the offsets are
   measured from the trigger before paint. */
.${PANEL_CLASS} {
  position: fixed;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 380px;
  max-width: calc(100vw - 24px);
  max-height: 60vh;
  overflow: hidden;
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: var(--dsw-elevation-prominent);
}
.${HEADER_CLASS} {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 10px 12px;
  box-sizing: border-box;
}
.${TITLE_CLASS} {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.${ICON_BUTTON_CLASS} {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.${ICON_BUTTON_CLASS}:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
}
.${BODY_CLASS} {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 12px 12px;
}
.${SECTION_CLASS} {
  margin: 0 0 10px;
}
.${SECTION_TITLE_CLASS} {
  margin: 8px 0;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  color: var(--dsw-alias-label-caption);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.${ROW_CLASS} {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.${VALUE_CLASS} {
  flex: none;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.${MODEL_CLASS} {
  margin-bottom: 6px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 10px;
}
.${MODEL_HEAD_CLASS} {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.${MODEL_LINE_CLASS} {
  margin-top: 4px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.${NOTE_CLASS} {
  margin: 4px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.${ERROR_CLASS} {
  margin: 4px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
`;
		/**
		* Inject the plugin stylesheet.
		* @returns the disposer removing this exact tag.
		*/
		function installMeterStyles() {
			const tag = document.createElement("style");
			tag.setAttribute(STYLE_ATTRIBUTE, STYLE_PLUGIN_ID);
			tag.textContent = CSS;
			document.head.appendChild(tag);
			return () => {
				tag.remove();
			};
		}
		//#endregion
		//#region src/client/useDismissOnOutsidePointer.ts
		/**
		* Dismissal for the trigger-owned usage popover.
		*
		* The panel is not a modal dialog: it closes when the pointer goes down
		* outside the trigger/root, and Escape closes it from the keyboard.
		*
		* @module dsh-api-meter/src/client/useDismissOnOutsidePointer
		*/
		/**
		* Close an open popover when a pointerdown lands outside its root element.
		* @param root - element containing both the trigger and the open surface.
		* @param open - whether the surface is showing; false detaches the listeners.
		* @param setOpen - state setter invoked with false on dismissal.
		* @param onEscape - optional extra cleanup, used to return focus to the trigger.
		*/
		function useDismissOnOutsidePointer(root, open, setOpen, onEscape) {
			(0, react.useEffect)(() => {
				if (!open) return;
				const closeOutside = (event) => {
					if (event.target instanceof Node && root.current?.contains(event.target) !== true) setOpen(false);
				};
				const closeOnEscape = (event) => {
					if (event.key !== "Escape") return;
					event.preventDefault();
					setOpen(false);
					onEscape?.();
				};
				document.addEventListener("pointerdown", closeOutside);
				document.addEventListener("keydown", closeOnEscape);
				return () => {
					document.removeEventListener("pointerdown", closeOutside);
					document.removeEventListener("keydown", closeOnEscape);
				};
			}, [
				root,
				open,
				setOpen,
				onEscape
			]);
		}
		//#endregion
		//#region src/client/ApiMeterPanel.tsx
		/**
		* The sidebar-foot API usage and balance action: a compact trigger that opens a
		* fixed popover above the sidebar footer.
		*
		* @module dsh-api-meter/src/client/ApiMeterPanel
		*/
		/** Local wall-clock rendering of one instant. */
		function localTime(at) {
			return new Date(at).toLocaleTimeString();
		}
		/** The one-figure balance summary shown in the trigger. */
		function balanceFigure(balance) {
			if (balance.state === "pending") return "…";
			if (balance.state !== "ok") return "—";
			const line = balance.lines[0];
			return line === void 0 ? "—" : `${line.total} ${line.currency}`;
		}
		/** One label/value line. */
		function Row({ label, value }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: ROW_CLASS,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: VALUE_CLASS,
					children: value
				})]
			});
		}
		/** Read-only API usage and balance panel for the sidebar footer. */
		function ApiMeterPanel({ wide, useMeter, onRead, onRefreshBalance, t }) {
			const snapshot = useMeter((value) => value);
			const [open, setOpen] = (0, react.useState)(false);
			const rootRef = (0, react.useRef)(null);
			const triggerRef = (0, react.useRef)(null);
			const panelId = (0, react.useId)();
			const [anchor, setAnchor] = (0, react.useState)();
			const restoreTriggerFocus = (0, react.useCallback)(() => {
				triggerRef.current?.focus();
			}, []);
			(0, react.useLayoutEffect)(() => {
				if (!open) return;
				const place = () => {
					const rect = rootRef.current?.getBoundingClientRect();
					if (rect !== void 0) setAnchor({
						left: rect.left,
						bottom: window.innerHeight - rect.top + 8
					});
				};
				place();
				window.addEventListener("resize", place);
				return () => {
					window.removeEventListener("resize", place);
				};
			}, [open]);
			useDismissOnOutsidePointer(rootRef, open, setOpen, restoreTriggerFocus);
			(0, react.useEffect)(() => {
				if (open) onRead();
			}, [open, onRead]);
			const status = snapshot.payload;
			const totals = status?.accounting.totals;
			const figure = totals === void 0 ? "—" : `${formatTokens(totals.totalTokens)} ${t("unit.tokens")} · ${status === void 0 ? "—" : balanceFigure(status.balance)}`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: wide ? LAYER_CLASS : `${LAYER_CLASS} ${RAIL_CLASS}`,
				"data-api-meter": true,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					ref: triggerRef,
					type: "button",
					className: BADGE_CLASS,
					"aria-label": t("trigger.aria"),
					"aria-expanded": open,
					"aria-controls": open ? panelId : void 0,
					"data-api-meter-trigger": true,
					onClick: () => {
						setOpen((value) => !value);
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconApiOutlineRegular, { size: wide ? 16 : 18 }), wide && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: BADGE_LABEL_CLASS,
						children: t("trigger.label")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: BADGE_COUNT_CLASS,
						children: figure
					})] })]
				}), open && anchor !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					id: panelId,
					className: PANEL_CLASS,
					style: anchor,
					"aria-label": t("panel.title"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: HEADER_CLASS,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TITLE_CLASS,
							children: t("panel.title")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: ICON_BUTTON_CLASS,
							"aria-label": t("panel.refresh"),
							onClick: onRefreshBalance,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconRefreshOutlineRegular, { size: 14 })
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: BODY_CLASS,
						children: [
							snapshot.failure !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: ERROR_CLASS,
								role: "alert",
								children: t("panel.failed", { message: snapshot.failure })
							}),
							status === void 0 && snapshot.failure === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: NOTE_CLASS,
								children: t("panel.loading")
							}),
							status !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
									className: SECTION_CLASS,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.requests"),
											value: formatCount(status.accounting.requests)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.rate"),
											value: `${formatTokens(status.accounting.tokensPerMinute)} ${t("unit.tokensPerMinute")}`
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.input"),
											value: formatCount(totals?.inputTokens ?? 0)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.cacheRead"),
											value: formatCount(totals?.cacheReadTokens ?? 0)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.cacheWrite"),
											value: formatCount(totals?.cacheWriteTokens ?? 0)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.output"),
											value: formatCount(totals?.outputTokens ?? 0)
										}),
										(totals?.reasoningTokens ?? 0) > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.reasoning"),
											value: formatCount(totals?.reasoningTokens ?? 0)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.total"),
											value: formatCount(totals?.totalTokens ?? 0)
										}),
										status.accounting.cost !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.cost"),
											value: `${status.accounting.cost.amount.toLocaleString("en-US", {
												minimumFractionDigits: 2,
												maximumFractionDigits: 4
											})} ${status.accounting.cost.currency}`
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.since"),
											value: localTime(status.accounting.since)
										}),
										status.accounting.lastActivityAt !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
											label: t("panel.lastActivity"),
											value: localTime(status.accounting.lastActivityAt)
										})
									]
								}),
								status.accounting.cost !== void 0 && status.accounting.cost.unpricedModels.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: NOTE_CLASS,
									children: t("panel.unpriced", { models: status.accounting.cost.unpricedModels.join(", ") })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
									className: SECTION_CLASS,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
											className: SECTION_TITLE_CLASS,
											children: t("panel.byModel")
										}),
										status.accounting.byModel.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: NOTE_CLASS,
											children: t("panel.empty")
										}),
										status.accounting.byModel.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: MODEL_CLASS,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: MODEL_HEAD_CLASS,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: entry.model }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: formatTokens(entry.totals.totalTokens) })]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: MODEL_LINE_CLASS,
												children: `${t("panel.input")} ${formatTokens(entry.totals.inputTokens)} · ${t("panel.cacheRead")} ${formatTokens(entry.totals.cacheReadTokens)} · ${t("panel.output")} ${formatTokens(entry.totals.outputTokens)}` + (entry.provider.length > 0 ? ` · ${entry.provider}` : "")
											})]
										}, `${entry.provider}\u0000${entry.model}`))
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
									className: SECTION_CLASS,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
											className: SECTION_TITLE_CLASS,
											children: t("panel.balance")
										}),
										status.balance.state === "pending" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: NOTE_CLASS,
											children: t("panel.balancePending")
										}),
										status.balance.state === "unconfigured" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: NOTE_CLASS,
											children: `${t("panel.balanceUnconfigured")}: ${status.balance.message}`
										}),
										status.balance.state === "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: ERROR_CLASS,
											role: "alert",
											children: `${t("panel.balanceError")}: ${status.balance.message}`
										}),
										status.balance.state === "ok" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
											!status.balance.isAvailable && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: ERROR_CLASS,
												children: t("panel.balanceUnavailable")
											}),
											status.balance.lines.map((line) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
												label: line.currency,
												value: `${t("panel.balanceTotal")} ${line.total} (${t("panel.granted")} ${line.granted} / ${t("panel.toppedUp")} ${line.toppedUp})`
											}, `${line.currency}-${line.total}`)),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: NOTE_CLASS,
												children: t("panel.readAt", { time: localTime(status.balance.fetchedAt) })
											})
										] })
									]
								})
							] })
						]
					})]
				})]
			});
		}
		//#endregion
		//#region src/client/feed.ts
		/** Compact one failure for display. */
		function failureText(error) {
			const message = error instanceof Error ? error.message : String(error);
			return message.length > 200 ? `${message.slice(0, 200)}…` : message;
		}
		/**
		* Create the polling feed.
		* @param options - route, cadence, and optional fetch override.
		* @returns the feed, already polling.
		*/
		function createMeterFeed(options) {
			const doFetch = options.fetchImpl ?? globalThis.fetch;
			const listeners = /* @__PURE__ */ new Set();
			let snapshot = { loading: true };
			let readInFlight;
			let balanceInFlight;
			let stopped = false;
			const publish = (next) => {
				snapshot = next;
				for (const listener of listeners) listener();
			};
			const run = async (method) => {
				try {
					const response = await doFetch(options.route, {
						method,
						headers: { accept: "application/json" },
						credentials: "same-origin"
					});
					if (!response.ok) {
						publish({
							...snapshot,
							failure: `HTTP ${String(response.status)}`,
							loading: false
						});
						return;
					}
					const payload = await response.json();
					publish({
						payload,
						loading: false
					});
				} catch (error) {
					publish({
						...snapshot,
						failure: failureText(error),
						loading: false
					});
				}
			};
			const refresh = () => {
				if (stopped) return;
				readInFlight ??= run("GET").finally(() => {
					readInFlight = void 0;
				});
			};
			const refreshBalance = () => {
				if (stopped) return;
				balanceInFlight ??= run("POST").finally(() => {
					balanceInFlight = void 0;
				});
			};
			refresh();
			const timer = setInterval(refresh, options.intervalMs);
			return {
				getSnapshot: () => snapshot,
				subscribe(listener) {
					listeners.add(listener);
					return () => {
						listeners.delete(listener);
					};
				},
				refresh,
				refreshBalance,
				stop() {
					stopped = true;
					clearInterval(timer);
					listeners.clear();
				}
			};
		}
		//#endregion
		//#region src/client/locales.ts
		/**
		* Panel dictionaries. The namespace is declared through `LocaleNamespaceMap`,
		* so `t` is key-checked at the component.
		*
		* @module dsh-api-meter/src/client/locales
		*/
		/** Locale namespace owned by this plugin. */
		const NS = "api-meter";
		/** Simplified Chinese copy. */
		const zh = {
			"trigger.aria": "API 用量与余额",
			"trigger.label": "API 用量",
			"panel.title": "API 用量与余额",
			"panel.refresh": "立即刷新",
			"panel.loading": "读取中…",
			"panel.failed": "读取失败：{message}",
			"panel.empty": "还没有统计到模型请求",
			"panel.requests": "请求数",
			"panel.rate": "最近一分钟",
			"panel.input": "输入(未缓存)",
			"panel.cacheRead": "缓存命中",
			"panel.cacheWrite": "缓存写入",
			"panel.output": "输出",
			"panel.reasoning": "其中推理",
			"panel.total": "合计",
			"panel.cost": "预估费用",
			"panel.unpriced": "未配置单价的模型：{models}",
			"panel.byModel": "按模型",
			"panel.since": "统计起点",
			"panel.lastActivity": "最近活动",
			"panel.balance": "账户余额",
			"panel.balancePending": "尚未读取",
			"panel.balanceUnconfigured": "凭据未配置",
			"panel.balanceError": "读取失败",
			"panel.balanceUnavailable": "账户当前不可用",
			"panel.balanceTotal": "总额",
			"panel.granted": "赠送",
			"panel.toppedUp": "充值",
			"panel.readAt": "读取于 {time}",
			"unit.tokensPerMinute": "tok/min",
			"unit.tokens": "tok"
		};
		/** English copy. */
		const en = {
			"trigger.aria": "API usage and balance",
			"trigger.label": "API usage",
			"panel.title": "API usage and balance",
			"panel.refresh": "Refresh now",
			"panel.loading": "Reading…",
			"panel.failed": "Read failed: {message}",
			"panel.empty": "No model request counted yet",
			"panel.requests": "Requests",
			"panel.rate": "Last minute",
			"panel.input": "Input (uncached)",
			"panel.cacheRead": "Cache read",
			"panel.cacheWrite": "Cache write",
			"panel.output": "Output",
			"panel.reasoning": "reasoning",
			"panel.total": "Total",
			"panel.cost": "Estimated cost",
			"panel.unpriced": "Models without a configured price: {models}",
			"panel.byModel": "By model",
			"panel.since": "Counting since",
			"panel.lastActivity": "Last activity",
			"panel.balance": "Account balance",
			"panel.balancePending": "not read yet",
			"panel.balanceUnconfigured": "credential unconfigured",
			"panel.balanceError": "read failed",
			"panel.balanceUnavailable": "account unavailable",
			"panel.balanceTotal": "total",
			"panel.granted": "granted",
			"panel.toppedUp": "topped up",
			"panel.readAt": "read at {time}",
			"unit.tokensPerMinute": "tok/min",
			"unit.tokens": "tok"
		};
		//#endregion
		//#region src/client/index.ts
		/** Polling cadence of the status route: fast enough to feel live, cheap enough to leave open. */
		const POLL_INTERVAL_MS = 5e3;
		/** Required services: the slot registry and the dictionary registry. */
		const inject = ["slots", "locale"];
		/**
		* Register the dictionary, the stylesheet, and the sidebar action.
		* @param ctx - the browser plugin's context.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "api-meter: dictionaries");
			ctx.effect(() => installMeterStyles(), "api-meter: styles");
			const feed = createMeterFeed({
				route: DEFAULT_STATUS_ROUTE,
				intervalMs: POLL_INTERVAL_MS
			});
			ctx.effect(() => () => {
				feed.stop();
			}, "api-meter: polling");
			ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
				name: "sidebar.footer.action",
				id: "api-meter",
				locale: NS,
				inject: () => ({
					hooks: { meter: feed },
					onRead: () => {
						feed.refresh();
					},
					onRefreshBalance: () => {
						feed.refreshBalance();
					}
				})
			}, ApiMeterPanel));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
