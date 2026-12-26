import { profilePatchSchema, updateProfile } from "@/lib/commerce/auth";
import { body, requireUser, route } from "@/lib/http";

export const GET = route(async (req) => ({ user: await requireUser(req) }));
export const PATCH = route(async (req) => ({
  user: await updateProfile(await requireUser(req), await body(req, profilePatchSchema)),
}));
