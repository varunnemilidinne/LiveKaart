// Native crash reports for the ops tracker (lib/ops.ts).
// iOS: MetricKit crash and hang diagnostics (delivered by iOS, usually on the next launch, up to a day later).
// Android 11+: ApplicationExitInfo records of crashes, native crashes and ANRs from earlier runs.
// Returns [] when the native module is not in the build (Expo Go, older builds).
import { requireOptionalNativeModule } from "expo";

export type NativeCrashReport = { kind: "crash" | "crash_native" | "anr" | "hang"; reason: string; ts: number; version?: string };

const Native = requireOptionalNativeModule<{ takeReports(): Promise<NativeCrashReport[]> }>("LkNativeCrash");

export async function takeNativeCrashReports(): Promise<NativeCrashReport[]> {
  if (!Native) return [];
  try {
    return await Native.takeReports();
  } catch {
    return [];
  }
}
