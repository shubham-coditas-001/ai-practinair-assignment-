import { z } from "zod";

/** Rejects javascript: and other unsafe schemes. */
export const httpUrl = z.url({ protocol: /^https?$/, message: "Enter a link starting with http:// or https://." });
export const id = z.uuid();
