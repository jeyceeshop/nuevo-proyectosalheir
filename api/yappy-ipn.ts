import { createIpnHandler } from "../server/yappy-button.js";
import { remote } from "../server/db.js";
export default createIpnHandler(remote);
