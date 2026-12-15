import { ApiProperty } from "@nestjs/swagger";
import { IsArray, IsEnum, IsOptional } from "class-validator";
import { IsNotEmptyString } from "../../../../common/decorators/is-not-empty-string.decorator";
import { DiscussionGroupKey } from "../../enum/discussion-group-key";
import { DiscussionsSort } from "../../enum/discussions-sort";
import { DiscussionsView } from "../../enum/discussions-view";

export class UserViewDiscussionsDto {
    @ApiProperty({ enum: DiscussionsSort, enumName: "DiscussionsSort" })
    @IsEnum(DiscussionsSort)
    sort: DiscussionsSort;

    @ApiProperty({ type: [String], required: false })
    @IsOptional()
    @IsArray()
    @IsNotEmptyString({ each: true })
    tags?: string[]

    @ApiProperty({ enum: DiscussionGroupKey, enumName: "DiscussionGroupKey", isArray: true })
    @IsArray()
    @IsEnum(DiscussionGroupKey, { each: true })
    collapsedGroups: DiscussionGroupKey[];

    @ApiProperty({ enum: DiscussionsView, enumName: "DiscussionsView" })
    @IsEnum(DiscussionsView)
    view: DiscussionsView
}
