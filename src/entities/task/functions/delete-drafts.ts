import { Prisma } from '../../../types/prisma'

// Drafts are removed for good: they have no history or messages worth keeping
export async function deleteDraftsTx(tx: Prisma.TransactionClient, where: Prisma.TaskWhereInput) {
  const draftWhere = { ...where, draft: true } satisfies Prisma.TaskWhereInput
  const taskWhere = { task: draftWhere }

  await Promise.all([
    tx.assigneeTaskStatus.deleteMany({ where: taskWhere }),
    tx.userViewedTasks.deleteMany({ where: taskWhere }),
    tx.archivedWorkspaceAssigneeTask.deleteMany({ where: taskWhere }),
    tx.archivedUserAssigneeTask.deleteMany({ where: taskWhere }),
    tx.message.deleteMany({ where: taskWhere }),
    tx.taskHistory.deleteMany({ where: taskWhere })
  ])

  return await tx.task.deleteMany({ where: draftWhere })
}
