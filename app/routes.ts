import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  layout("routes/app-layout.tsx", [
    index("routes/time.tsx"),
    route("projekte", "routes/projects.tsx"),
    route("projekte/neu", "routes/project-new.tsx"),
    route("projekte/:id", "routes/project-detail.tsx"),
    route("projekte/:id/bearbeiten", "routes/project-edit.tsx"),
    route("projekte/:id/export-daten", "routes/project-export-data.tsx"),
    route("kunden", "routes/clients.tsx"),
    route("team", "routes/people.tsx"),
    route("mitarbeiter", "routes/people-redirect.tsx"),
    route("tags", "routes/tags.tsx"),
    route("einstellungen", "routes/settings.tsx"),
  ]),
  route("dev-user", "routes/dev-user.tsx"),
] satisfies RouteConfig;
