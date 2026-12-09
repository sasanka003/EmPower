import "server-only";

/** Public contract of the notify module. To notify or email someone, use @emlynk/notify/system from system code. */
export { unreadCount, listMyNotifications, type Notification } from "./server/queries";
export { templateOptions } from "./server/templates";
