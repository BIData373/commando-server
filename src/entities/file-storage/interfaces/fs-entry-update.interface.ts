import { IFsEntryFieldsToPatch } from './fs-entry-fields-to-patch.interface';

export interface IFsEntryUpdate {
  fsEntryId: string;
  fieldsToPatch: IFsEntryFieldsToPatch;
}
