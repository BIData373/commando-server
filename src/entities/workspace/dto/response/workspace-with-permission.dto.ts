import { Exclude, Transform } from 'class-transformer';
import { ExposeProperty } from '../../../../common/decorators/expose-property.decorator';
import { PermissionType } from '../../../../types/prisma';
import { WorkspaceDto } from './workspace.dto';

@Exclude()
export class WorkspaceWithPermissionDto extends WorkspaceDto {
  @ExposeProperty({ enumName: 'PermissionType', enum: PermissionType, nullable: true })
  @Transform(({ obj }) => obj.permissionType ?? obj.permissions?.[0]?.type ?? null)
  permissionType: PermissionType | null;

  @ExposeProperty()
  @Transform(({ obj }) => (obj.userWorkspaceVisits?.length ?? 0) > 0)
  hasEnteredWorkspace: boolean;
}
