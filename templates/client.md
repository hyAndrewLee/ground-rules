# Client conventions

- On stacks supporting file-based routing, follow the framework's routing convention. In Next App Router, give every top-level page its own page-scoped client context provider boundary, including static pages. Keep server pages server components that render this client boundary; never call useContext directly in a server component.
- Context composes focused atomic business hooks and exposes their values/actions; don't accumulate business logic in a giant provider. Hooks may use ordinary React hooks internally without being wrapped in context unnecessarily.
- Compose visual components in top-to-bottom, left-to-right reading order. At the page boundary, dynamically import overlays (modals, dialogs, sheets, drawers) only when opened; do not eagerly mount hidden overlays or preload them. Preserve keyboard, focus management and accessible names.
