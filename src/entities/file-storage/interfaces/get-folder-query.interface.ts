import { FolderOrderBy } from '../types/folder-order-by.enum';

export interface IGetFolderQuery {
  limit?: number;
  offset?: number;
  orderBy?: FolderOrderBy;
}
