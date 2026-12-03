import { Exclude } from "class-transformer";
import { ExposeProperty } from "../../../../common/decorators/expose-property.decorator";
import { WorkspaceStatusType } from "../../../../types/prisma";

@Exclude()
export class TasksCountsDto implements Record<WorkspaceStatusType, number> {
  @ExposeProperty()
  NOT_STARTED: number;

  @ExposeProperty()
  IN_PROGRESS: number;

  @ExposeProperty()
  COMPLETED: number;
}
