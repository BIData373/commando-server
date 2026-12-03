import { TaskCountsDto } from '../dto/response/task-counts.dto'

export type SourceIdWithTaskCounts = {
  sourceId: number,
  taskCounts: TaskCountsDto
}
