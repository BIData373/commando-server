import { Exclude, Type } from "class-transformer"
import { ExposeProperty } from "../../../../common/decorators/expose-property.decorator"
import { AssigneeDto } from "../../../assignee/dto/response/assignee.dto"
import { WorkspaceStatusDto } from "../../../workspace-status/dto/response/workspace-status.dto"

@Exclude()
export class AssigneeStatusDto {
    @ExposeProperty({ type: AssigneeDto })
    @Type(() => AssigneeDto)
    assignee: AssigneeDto

    @ExposeProperty({ type: WorkspaceStatusDto })
    @Type(() => WorkspaceStatusDto)
    status: WorkspaceStatusDto

    @ExposeProperty({ type: Date })
    @Type(() => Date)
    statusUpdatedAt: Date

    @ExposeProperty({ type: String, nullable: true })
    description: string | null

    @ExposeProperty({ type: Date, nullable: true })
    @Type(() => Date)
    personalArchivedAt: Date | null

    @ExposeProperty({ type: Date, nullable: true })
    @Type(() => Date)
    workspaceArchivedAt: Date | null

    @ExposeProperty()
    editable: boolean
}