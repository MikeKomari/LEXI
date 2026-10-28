import { handleSession } from "@/server/auth-handlers";
import { withAccounts } from "@/server/runtime";

export function GET(request: Request) {
  return withAccounts((deps) => handleSession(request, deps));
}
