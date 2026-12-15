# DMonitoring overview canvas

This project-scoped Copilot extension provides a visual guide to the repository's monitor-check workflow,
status transitions, and operational limits. It is not connected to the production database and does not
show live monitor health.

The canvas is declared as `dmonitoring-overview`. In a Copilot runtime that supports extension canvases,
open it to see the workflow guide. The `get_check_flow` action returns the corresponding implementation
details and source file paths to the agent.
