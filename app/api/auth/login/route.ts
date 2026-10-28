import { handleLogin } from "@/server/auth-handlers";
import { withAccounts } from "@/server/runtime";

export function POST(request: Request) {
  return withAccounts((deps) => handleLogin(request, deps));
}
