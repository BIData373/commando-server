import { Exclude, Type } from "class-transformer";
import { ExposeProperty } from "../../../../common/decorators/expose-property.decorator";
import { UserViewDashboardDto } from "../request/user-view-dashboard.dto";
import { UserViewDiscussionsDto } from "../request/user-view-discussions.dto";
import { UserViewTableDto } from "../request/user-view-table.dto";

@Exclude()
export class UserViewDto {
    
    @ExposeProperty({ type: UserViewTableDto })
    @Type(() => UserViewTableDto)
    table: UserViewTableDto;

    @ExposeProperty({ type: UserViewDashboardDto })
    @Type(() => UserViewDashboardDto)
    dashboard: UserViewDashboardDto;

    @ExposeProperty({ type: UserViewDiscussionsDto, required: false })
    @Type(() => UserViewDiscussionsDto)
    discussions?: UserViewDiscussionsDto;
}
