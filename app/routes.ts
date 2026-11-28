import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  layout("routes/app-layout.tsx", [index("routes/time.tsx")]),
  route("dev-user", "routes/dev-user.tsx"),
] satisfies RouteConfig;
