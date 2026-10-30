import { handleRegister } from "@/server/auth-handlers";
import { withAccounts } from "@/server/runtime";

export function POST(request: Request) {
  return withAccounts((deps) => handleRegister(request, deps));
}
