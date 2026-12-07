import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsOptional, ValidateNested } from "class-validator";
import { UserViewDashboardDto } from "./user-view-dashboard.dto";
import { UserViewDiscussionsDto } from "./user-view-discussions.dto";
import { UserViewTableDto } from "./user-view-table.dto";

export class UserViewDto {
    @ApiProperty({ type: UserViewTableDto })
    @ValidateNested()
    @Type(() => UserViewTableDto)
    table: UserViewTableDto;

    @ApiProperty({ type: UserViewDashboardDto })
    @ValidateNested()
    @Type(() => UserViewDashboardDto)
    dashboard: UserViewDashboardDto;

    @ApiPropertyOptional({ type: UserViewDiscussionsDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => UserViewDiscussionsDto)
    discussions?: UserViewDiscussionsDto;
}
