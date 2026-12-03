// Local API for the public static build. Same function names and
// argument shapes the UI calls, backed by the client-side engine in
// ./engine.ts (ESPN in the browser + a localStorage record) instead of
// server actions. All functions are async so call sites are unchanged.

import {
  deletePick,
  deleteTip,
  getBoard,
  logTip,
  refreshFeed,
  savePlayerName,
  setTipResult,
  submitPick,
} from "./engine";

export const api = {
  getBoard: (args: {}) => Promise.resolve(getBoard(args)),
  refreshFeed: (args: {}) => refreshFeed(args),
  logTip: (args: { fixtureId: string }) => Promise.resolve(logTip(args)),
  setTipResult: (args: { tipId: number; result: "landed" | "lost" | "void" | "pending" }) =>
    Promise.resolve(setTipResult(args)),
  deleteTip: (args: { tipId: number }) => Promise.resolve(deleteTip(args)),
  submitPick: (args: { fixtureId: string; homeGoals: number; awayGoals: number }) =>
    Promise.resolve(submitPick(args)),
  deletePick: (args: { pickId: number }) => Promise.resolve(deletePick(args)),
  savePlayerName: (args: { name: string }) => Promise.resolve(savePlayerName(args)),
};

// Helper types so client code can do
//     import { api, type ApiResponse } from "./api";
//     type Board = ApiResponse<typeof api, "getBoard">;
export type ApiResponse<T, K extends keyof T> = T[K] extends (...args: never[]) => unknown
  ? Awaited<ReturnType<T[K]>>
  : never;
export type ApiRequest<T, K extends keyof T> = T[K] extends (args: infer A) => unknown ? A : never;
