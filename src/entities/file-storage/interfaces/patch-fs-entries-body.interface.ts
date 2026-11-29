import { IFsEntryUpdate } from './fs-entry-update.interface';

export interface IPatchFsEntriesBody {
  fsEntriesToUpdate: IFsEntryUpdate[];
}
