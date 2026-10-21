import "fake-indexeddb/auto";
import { configure } from "@testing-library/dom";

// findBy and waitFor give up after one second by default, which a busy worker
// can exceed while a screen round-trips through fake-indexeddb.
configure({ asyncUtilTimeout: 5000 });
