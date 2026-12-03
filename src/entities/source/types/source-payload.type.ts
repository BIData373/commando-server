import { Prisma } from "../../../types/prisma";
import { SourceService } from "../source.service";

export type SourcePayload = Prisma.SourceGetPayload<{ include: typeof SourceService.include }>
