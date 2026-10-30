import { handlePull, handlePush } from "@/server/sync-handlers";
import { withAccounts } from "@/server/runtime";

export function GET(request: Request) {
  return withAccounts((deps) => handlePull(request, deps));
}

export function PUT(request: Request) {
  return withAccounts((deps) => handlePush(request, deps));
}
