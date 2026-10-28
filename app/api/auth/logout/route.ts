import { handleLogout } from "@/server/auth-handlers";
import { withAccounts } from "@/server/runtime";

export function POST(request: Request) {
  return withAccounts((deps) => handleLogout(request, deps));
}
