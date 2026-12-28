import { createHandler } from "../server/handler.js";
import { remote } from "../server/db.js";
export default createHandler(remote);
