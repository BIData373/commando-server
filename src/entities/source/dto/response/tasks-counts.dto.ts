import { Exclude } from "class-transformer";
import { ExposeProperty } from "../../../../common/decorators/expose-property.decorator";

@Exclude()
export class TasksCountsDto {
  @ExposeProperty()
  not_started: number;

  @ExposeProperty()
  in_progress: number;

  @ExposeProperty()
  done: number;
}