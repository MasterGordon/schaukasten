const events = { on() {}, off() {}, emit() {} };
const router = { route: "/", pathname: "/", asPath: "/", basePath: "", query: {}, isReady: true, isFallback: false, events, push: async () => true, replace: async () => true, reload() {}, back() {}, prefetch: async () => {}, beforePopState() {} };
export default router;
export const useRouter = () => router;
export const withRouter = (C) => C;
