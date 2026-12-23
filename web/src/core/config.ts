/* Study settings. Mutable on purpose: tests flip TOPIC_KNOWLEDGE and ENDPOINT_URL. */
export interface Config {
  /** Google Apps Script web-app URL ending in /exec. Empty string = preview mode (nothing is sent, JSON download is offered). */
  ENDPOINT_URL: string;
  RESEARCHER: string;
  EMAIL: string;
  STUDY_VERSION: string;
  /** per_trial: familiarity is rated in step A of every trial. pre_task: one screen before trial 1 rates the 8 assigned topics. */
  TOPIC_KNOWLEDGE: "per_trial" | "pre_task";
  /** Computer-only gate: coarse pointer AND window narrower than 768 px is turned away. */
  DEVICE_GATE: boolean;
}

export const CONFIG: Config = {
  // A build or dev server started with VITE_ENDPOINT_URL set (also to the empty string) uses that value instead. The empty string is preview mode: nothing is sent.
  ENDPOINT_URL: (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ENDPOINT_URL ?? "https://script.google.com/macros/s/AKfycbwa3h1yjsMKIgUfV0SqqofQBoUASGQgcKvmrSInK6XFwYGeeyr3swBz0u2q4RmFO-3r-w/exec",
  RESEARCHER: "Uddeshya Singh",
  EMAIL: "uddeshya.singh@student.hnu.de",
  STUDY_VERSION: "v5.0-2026-12-23",
  TOPIC_KNOWLEDGE: "per_trial",
  DEVICE_GATE: true,
};
