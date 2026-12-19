import { cronJobs } from "convex/server"
import { internal } from "./_generated/api"
const crons = cronJobs()
crons.interval(
  "Expire tutor suggestions",
  { minutes: 1 },
  internal.selections.cleanup,
  {}
)
export default crons
