"use server";

import { runAction } from "@/lib/action";
import { sendSimulated, simRequestSchema } from "@/server/simulator/service";

/** One request per call, so the page can show the progress of a scenario. */
export async function sendSimulatedAction(input: unknown) {
  return runAction(simRequestSchema, input, sendSimulated);
}
