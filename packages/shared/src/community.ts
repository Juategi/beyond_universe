import { z } from "zod";

export const steamId = z.string().regex(/^7656119\d{10}$/);
export const category = z.enum(["content", "mechanic", "system", "gamemode", "architecture"]);
export const scopes = z.enum(["proposals:create", "files:write", "checks:run", "integration:request"]);
export const newToken = z.strictObject({
  name: z.string().trim().min(1).max(64),
  scopes: z.array(scopes).min(1).max(4),
});
export const newProposal = z
  .strictObject({
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().min(5).max(4000),
    category,
    target: z
      .string()
      .regex(/^[a-z][a-z0-9-]{1,47}$/)
      .optional(),
  })
  .refine((p) => p.category === "architecture" || !!p.target, {
    message: "Indica el identificador de destino.",
  });

export const policy = z.strictObject({
  quorum: z.int().positive(),
  approval: z.number().positive().max(1),
  requiresMaintainerReview: z.boolean().default(false),
});
export const rules = policy.extend({
  durationHours: z.number().positive().max(8760),
  allowVoteChange: z.boolean(),
  minAccountAgeDays: z.int().nonnegative().max(36500),
});
export const proposal = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  category,
  target: z.string().nullable(),
  author: steamId,
  agents: z.array(z.string()),
  created: z.number(),
  status: z.enum([
    "draft",
    "in_development",
    "checks_running",
    "checks_failed",
    "preview_ready",
    "voting",
    "approved",
    "rejected",
    "expired",
    "merging",
    "merged",
  ]),
  revision: z.string().nullable(),
  changes: z.array(z.string()),
  permissions: z.array(z.string()),
  report: z.string(),
  reviewer: steamId.nullable(),
  release: z.string().nullable(),
  closes: z.number().nullable(),
  rules: rules.nullable(),
  yes: z.number(),
  no: z.number(),
  mine: z.boolean().nullable(),
});
export type Proposal = z.infer<typeof proposal>;
export const community = z.object({
  steamId: steamId.nullable(),
  simulated: z.boolean(),
  maintainer: z.boolean(),
  pipeline: z.boolean(),
  eligibleSince: z.number().nullable(),
  proposals: z.array(proposal),
  tokens: z.array(newToken.extend({ id: z.uuid(), expires: z.number() })),
});
export const tokenResult = z.object({ token: z.string() });
export const vote = z.strictObject({ approve: z.boolean() });
export const files = z.strictObject({
  files: z
    .array(z.strictObject({ path: z.string().max(180), content: z.string().max(200000) }))
    .min(1)
    .max(40),
});
