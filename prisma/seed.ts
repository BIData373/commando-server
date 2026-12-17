import { PrismaPg } from '@prisma/adapter-pg';
import { databaseUrl, postgresPrismaUrl } from '../src/common/consts/env';
import { DEFAULT_STATUSES } from '../src/entities/workspace-status/consts/default-statuses';
import { DeadlineType, ExtractionStatus, HistoryAction, PermissionType, PrismaClient, TaskCreationType, WorkspaceStatusType } from '../src/types/prisma';

const connectionString = postgresPrismaUrl ?? databaseUrl
const adapter = new PrismaPg({ connectionString })
const prisma = new PrismaClient({ adapter });

// ── Overload mode (performance testing) ─────────────────────────────────────
// Adds a pile of generated tasks/assignees to workspace 1 (hativa) on top of the hand-written seed.
//   npm run db:seed:overload --env=dev                          → defaults below
//   npm run db:seed:overload --env=dev -- --tasks=50000         → override any of them
//   npx prisma db seed -- --tasks=2000 --assignees=20           → passing a count implies overload
//   flags: --tasks, --sources, --assignees, --max-assignees-per-task
const OVERLOAD_DEFAULTS = { tasks: 10_000, sources: 1_000, assignees: 50, maxAssigneesPerTask: 5 };
const OVERLOAD_CHUNK_SIZE = 1_000;

const parseSeedArgs = () => {
  const argv = process.argv.slice(2);
  const readCount = (name: string) => {
    const raw = argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
    if (raw === undefined) return undefined;

    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer, got "${raw}"`);
    return value;
  };

  const tasks = readCount('tasks');
  const sources = readCount('sources');
  const assignees = readCount('assignees');
  const maxAssigneesPerTask = readCount('max-assignees-per-task');

  const enabled = argv.includes('--overload') || [tasks, sources, assignees, maxAssigneesPerTask].some((v) => v !== undefined);
  if (!enabled) return null;

  return {
    tasks: tasks ?? OVERLOAD_DEFAULTS.tasks,
    sources: sources ?? OVERLOAD_DEFAULTS.sources,
    assignees: assignees ?? OVERLOAD_DEFAULTS.assignees,
    maxAssigneesPerTask: maxAssigneesPerTask ?? OVERLOAD_DEFAULTS.maxAssigneesPerTask,
  };
};

const overload = parseSeedArgs();

const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
const sample = <T>(items: readonly T[], count: number) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
};
const chunk = <T>(items: readonly T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

async function main() {
  console.log('🌱 Seeding database...');

  console.time('* DB Clean Up')
  // Cleanup in reverse FK dependency order
  await prisma.archivedUserAssigneeTask.deleteMany();
  await prisma.archivedWorkspaceAssigneeTask.deleteMany();
  await prisma.userView.deleteMany();
  await prisma.userViewedTasks.deleteMany();
  await prisma.userWorkspaceVisits.deleteMany();
  await prisma.workspaceRequest.deleteMany();
  await prisma.taskHistory.deleteMany();
  await prisma.message.deleteMany();
  await prisma.assigneeTaskStatus.deleteMany();
  await prisma.task.deleteMany();
  await prisma.sourceAttachment.deleteMany();
  await prisma.source.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.assigneeGroup.deleteMany();
  await prisma.assignee.deleteMany();
  await prisma.workspaceStatus.deleteMany();
  await prisma.workspace.deleteMany();
  await prisma.pikud.deleteMany();
  await prisma.user.deleteMany();
  console.timeEnd('* DB Clean Up')

  console.log('* Creating Users')
  // ── Users ─────────────────────────────────────────────────────────────────
  const [u1, u2, u3, u4, u5, u6, u7, u8, u9, u10, u11, u12] = await Promise.all([
    prisma.user.create({ data: { upn: 'yael', info: { upn: 'yael', name: 'סא"ל כהן', displayName: 'סא"ל כהן', } } }),
    prisma.user.create({ data: { upn: 'avi', info: { upn: 'avi', name: 'רס"ן לוי', displayName: 'רס"ן לוי', } } }),
    prisma.user.create({ data: { upn: 'dana', info: { upn: 'dana', name: 'סרן מזרחי', displayName: 'סרן מזרחי', } } }),
    prisma.user.create({ data: { upn: 'moshe', info: { upn: 'moshe', name: 'רב"ט ישראלי', displayName: 'רב"ט ישראלי', } } }),
    prisma.user.create({ data: { upn: 'noa', info: { upn: 'noa', name: 'סמ"ר ברק', displayName: 'סמ"ר ברק', } } }),
    prisma.user.create({ data: { upn: 'oren', info: { upn: 'oren', name: 'נועה ברקוביץ', displayName: 'נועה ברקוביץ', } } }),
    prisma.user.create({ data: { upn: 'shapira', info: { upn: 'shapira', name: 'אורן שפירא', displayName: 'אורן שפירא', } } }),
    prisma.user.create({ data: { upn: 'tamar', info: { upn: 'tamar', name: 'תמר אבידן', displayName: 'תמר אבידן', } } }),
    prisma.user.create({ data: { upn: 'gil', info: { upn: 'gil', name: 'גיל נחמן', displayName: 'גיל נחמן', } } }),
    prisma.user.create({ data: { upn: 'sara', info: { upn: 'sara', name: 'שרה ויסמן', displayName: 'שרה ויסמן', } } }),
    prisma.user.create({ data: { upn: 'binyamin', info: { upn: 'binyamin', name: 'בנימין חזן', displayName: 'בנימין חזן', } } }),
    prisma.user.create({ data: { upn: 'dina', info: { upn: 'dina', name: 'דינה אורן', displayName: 'דינה אורן', } } }),
  ]);

  console.log('* Creating Pikuds')
  // ── Pikud ─────────────────────────────────────────────────────────────────
  const pikud = await prisma.pikud.create({
    data: { name: 'פיקוד מרכז', createdById: u1.id, updatedById: u1.id },
  });

  console.log('* Creating Workspaces')
  // ── Workspaces ────────────────────────────────────────────────────────────
  const [ws1, ws2, ws3] = await Promise.all([
    prisma.workspace.create({
      data: { title: 'מפקדת חטיבה', urlName: 'hativa', pikudId: pikud.id, createdById: u1.id, updatedById: u1.id },
    }),
    prisma.workspace.create({
      data: { title: 'מערך תקשו"ב', urlName: 'techshuv', pikudId: pikud.id, createdById: u2.id, updatedById: u2.id },
    }),
    prisma.workspace.create({
      data: { title: 'מערך לוגיסטי', urlName: 'logistics', pikudId: pikud.id, createdById: u3.id, updatedById: u3.id },
    }),
  ]);

  console.log('* Creating Workspace Statuses')
  // ── WorkspaceStatuses (3 per workspace) ───────────────────────────────────
  const createStatuses = (workspaceId: number) =>
    Promise.all(DEFAULT_STATUSES.map((s) => prisma.workspaceStatus.create({ data: { ...s, workspaceId } })));

  const [
    [ws1NotStarted, ws1InProgress, ws1Completed],
    [ws2NotStarted, ws2InProgress, ws2Completed],
    [ws3NotStarted, ws3InProgress, ws3Completed],
  ] = await Promise.all([createStatuses(ws1.id), createStatuses(ws2.id), createStatuses(ws3.id)]);

  const statusIdByType = {
    [ws1.id]: { [WorkspaceStatusType.NOT_STARTED]: ws1NotStarted.id, [WorkspaceStatusType.IN_PROGRESS]: ws1InProgress.id, [WorkspaceStatusType.COMPLETED]: ws1Completed.id },
    [ws2.id]: { [WorkspaceStatusType.NOT_STARTED]: ws2NotStarted.id, [WorkspaceStatusType.IN_PROGRESS]: ws2InProgress.id, [WorkspaceStatusType.COMPLETED]: ws2Completed.id },
    [ws3.id]: { [WorkspaceStatusType.NOT_STARTED]: ws3NotStarted.id, [WorkspaceStatusType.IN_PROGRESS]: ws3InProgress.id, [WorkspaceStatusType.COMPLETED]: ws3Completed.id },
  } as Record<number, Record<string, number>>;

  console.log('* Creating Assignees')
  // ── Assignees ─────────────────────────────────────────────────────────────
  const [a1, a2, a3, a4, a5, a6, a7, a8] = await Promise.all([
    // workspace 1
    prisma.assignee.create({ data: { name: 'מחלקת מבצעים', color: '#3B82F6', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u1.id }, { userId: u2.id }] } } }),
    prisma.assignee.create({ data: { name: 'צוות לוגיסטיקה', color: '#10B981', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u3.id }, { userId: u4.id }] } } }),
    prisma.assignee.create({ data: { name: 'קצינת מודיעין', color: '#F59E0B', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u5.id }] } } }),
    prisma.assignee.create({ data: { name: "פלוגה א'", color: '#EF4444', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u4.id }, { userId: u6.id }] } } }),
    prisma.assignee.create({ data: { name: 'קצין קשר', color: '#8B5CF6', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u5.id }, { userId: u6.id }] } } }),
    prisma.assignee.create({ data: { name: 'מפקדת הגדוד', color: '#EC4899', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id, users: { create: [{ userId: u1.id }, { userId: u2.id }, { userId: u3.id }] } } }),
    // workspace 2
    prisma.assignee.create({ data: { name: 'צוות פיתוח', color: '#06B6D4', workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id, users: { create: [{ userId: u2.id }, { userId: u4.id }, { userId: u5.id }] } } }),
    // workspace 3
    prisma.assignee.create({ data: { name: 'צוות לוגיסטי', color: '#F97316', workspaceId: ws3.id, createdById: u3.id, updatedById: u3.id, users: { create: [{ userId: u3.id }, { userId: u6.id }, { userId: u7.id }] } } }),
  ]);

  console.log('* Creating Permissions')
  // ── Permissions ───────────────────────────────────────────────────────────
  await prisma.permission.createMany({
    data: [
      // workspace 1 (env-01: users 1–6)
      { userId: u1.id, workspaceId: ws1.id, type: PermissionType.MANAGER },
      { userId: u2.id, workspaceId: ws1.id, type: PermissionType.MANAGER },
      { userId: u3.id, workspaceId: ws1.id, type: PermissionType.VIEWER },
      { userId: u4.id, workspaceId: ws1.id, type: PermissionType.VIEWER },
      { userId: u5.id, workspaceId: ws1.id, type: PermissionType.VIEWER },
      { userId: u6.id, workspaceId: ws1.id, type: PermissionType.VIEWER },
      // workspace 2
      { userId: u2.id, workspaceId: ws2.id, type: PermissionType.MANAGER },
      { userId: u4.id, workspaceId: ws2.id, type: PermissionType.VIEWER },
      { userId: u5.id, workspaceId: ws2.id, type: PermissionType.VIEWER },
      // workspace 3
      { userId: u3.id, workspaceId: ws3.id, type: PermissionType.MANAGER },
      { userId: u1.id, workspaceId: ws3.id, type: PermissionType.VIEWER },
      { userId: u6.id, workspaceId: ws3.id, type: PermissionType.VIEWER },
    ],
  });

  console.log('* Creating Tags')
  // ── Tags ──────────────────────────────────────────────────────────────────
  const [tBudget, tHR, tIT, tOps, tField, tDev, tQA] = await Promise.all([
    prisma.tag.create({ data: { name: 'תקציב', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.tag.create({ data: { name: 'כ"א', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.tag.create({ data: { name: 'תקשו"ב', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.tag.create({ data: { name: 'מבצעים', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.tag.create({ data: { name: 'פקש"ש', workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.tag.create({ data: { name: 'פיתוח', workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.tag.create({ data: { name: 'בקרה', workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id } }),
  ]);

  console.log('* Creating Sources')
  // ── Sources ───────────────────────────────────────────────────────────────
  const [
    src01, src02, src03, src04, src05, src06, src07, src08, src09,
    src10, src11, src12, src13, src14, src15, src16, src17,
  ] = await Promise.all([
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת הנהלה', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'דיון עם סמנכ"ל טכנולוגיה', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת הנהלה', draft: false, workspaceId: ws1.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת שיווק', draft: false, workspaceId: ws1.id, createdById: u3.id, updatedById: u3.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת דירקטוריון', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'החלטת הנהלה', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ועדת ביקורת', draft: true, workspaceId: ws1.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'דוח תקלות ינואר', draft: false, workspaceId: ws1.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת הנהלה', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'מחלקת רכש', draft: false, workspaceId: ws1.id, createdById: u4.id, updatedById: u4.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'מחלקת משאבי אנוש', draft: true, workspaceId: ws1.id, createdById: u3.id, updatedById: u3.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת דירקטוריון', draft: false, workspaceId: ws1.id, createdById: u1.id, updatedById: u1.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'Sprint Planning', draft: false, workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'Retro', draft: false, workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'Sprint Planning', draft: true, workspaceId: ws2.id, createdById: u2.id, updatedById: u2.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת שיווק', draft: false, workspaceId: ws3.id, createdById: u3.id, updatedById: u3.id } }),
    prisma.source.create({ data: { date: new Date(), name: 'ישיבת הנהלה', draft: false, workspaceId: ws3.id, createdById: u3.id, updatedById: u3.id } }),
  ]);

  console.log('* Creating Source Attachments')
  // ── SourceAttachments ─────────────────────────────────────────────────────
  const attachmentDefs = [
    { key: 'sources/seed-01.pdf', name: 'סיכום ישיבת הנהלה.pdf', source: src01, visibleToAssignees: true },
    { key: 'sources/seed-02.pptx', name: 'מצגת תקציב.pptx', source: src01, visibleToAssignees: false },
    { key: 'sources/seed-03.pdf', name: 'פרוטוקול דירקטוריון.pdf', source: src05, extractionStatus: ExtractionStatus.FINISHED_WITH_TASKS },
    { key: 'sources/seed-04.docx', name: 'טיוטת דוח ביקורת.docx', source: src07, visibleToAssignees: true, extractionStatus: ExtractionStatus.PENDING },
    { key: 'sources/seed-05.pdf', name: 'Sprint Planning.pdf', source: src13, extractionStatus: ExtractionStatus.FINISHED_WITHOUT_TASKS },
    { key: 'sources/seed-06.pdf', name: 'Retro Notes.pdf', source: src14, visibleToAssignees: true, extractionStatus: ExtractionStatus.FINISHED_WITH_TASKS },
    { key: 'sources/seed-07.pdf', name: 'Code Review.pdf', source: src15, extractionStatus: ExtractionStatus.AI_SERVICE_ERROR },
    { key: 'sources/seed-08.pdf', name: 'תכנית כנס.pdf', source: src16, visibleToAssignees: true },
    { key: 'sources/seed-09.xlsx', name: 'תוצאות סקר.xlsx', source: src17, visibleToAssignees: false },
  ];

  await prisma.sourceAttachment.createMany({
    data: attachmentDefs.map(({ source, ...def }) => ({
      ...def,
      sourceId: source.id,
      createdById: source.createdById,
      updatedById: source.createdById,
    })),
  });

  const RANDOM_DESCRIPTIONS = [
    'ממתין לאישור מהגורם המוסמך',
    'בתהליך ביצוע — צפוי להסתיים עד סוף השבוע',
    'הועבר לטיפול הגורם הרלוונטי',
    'נדרש תיאום עם יחידות נוספות לפני המשך',
    'בבדיקה — ממתין לקבלת נתונים משלימים',
    'הושלם שלב ראשוני, ממשיך לשלב הבא',
    'בתכנון — טרם החל ביצוע',
    'ממתין לתגובת הספק',
    'בביצוע — נתקל בעיכוב קל, מטופל',
    'הסתיים בהצלחה, ממתין לאימות סופי',
  ];
  const randomDesc = () => RANDOM_DESCRIPTIONS[Math.floor(Math.random() * RANDOM_DESCRIPTIONS.length)];

  // Task.statusId is its own column, but the seed derives it from the assignee statuses so the data
  // stays coherent: all done → COMPLETED, none started → NOT_STARTED, anything mixed → IN_PROGRESS.
  const taskStatusType = (assignees: { statusType: WorkspaceStatusType }[]) => {
    if (assignees.length === 0) return WorkspaceStatusType.NOT_STARTED;
    if (assignees.every((a) => a.statusType === WorkspaceStatusType.COMPLETED)) return WorkspaceStatusType.COMPLETED;
    if (assignees.every((a) => a.statusType === WorkspaceStatusType.NOT_STARTED)) return WorkspaceStatusType.NOT_STARTED;
    return WorkspaceStatusType.IN_PROGRESS;
  };

  // ── Tasks + AssigneeTaskStatus + TaskHistory ───────────────────────────────
  const taskDefs = [
    {
      title: 'הכנת תקציב שנתי לשנת 2026',
      description: '## משימה\nיש להכין את התקציב השנתי לשנת 2026 כולל:\n- תקציב תפעולי\n- תקציב פיתוח\n- תקציב שיווק\n\n### הערות\nיש לתאם עם מחלקת כספים לגבי תחזיות ההכנסות.',
      flagged: true,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-03-01T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src01.id, createdById: u1.id,
      tagIds: [tBudget.id, tHR.id],
      assignees: [
        { assigneeId: a1.id, statusType: WorkspaceStatusType.IN_PROGRESS },
        { assigneeId: a2.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'גיוס מנהל פיתוח בכיר',
      description: 'יש לפתוח תהליך גיוס למנהל פיתוח בכיר. כולל:\n- הגדרת דרישות התפקיד\n- פרסום המשרה\n- סינון ראשוני של מועמדים',
      flagged: true,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.IMMEDIATE,
      workspaceId: ws1.id, sourceId: src02.id, createdById: u1.id,
      tagIds: [tHR.id],
      assignees: [
        { assigneeId: a3.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'עדכון מדיניות אבטחת מידע',
      description: 'עדכון מדיניות אבטחת המידע בהתאם לתקנות החדשות. יש לכלול:\n- סקירת נהלים קיימים\n- התאמה לרגולציה\n- הדרכת עובדים',
      flagged: false,
      creationType: TaskCreationType.AI_HUMAN,
      deadlineType: DeadlineType.DATE,
      dueDate: new Date('2026-02-28T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src03.id, createdById: u2.id,
      tagIds: [tIT.id, tField.id],
      assignees: [
        { assigneeId: a5.id, statusType: WorkspaceStatusType.IN_PROGRESS },
        { assigneeId: a4.id, statusType: WorkspaceStatusType.IN_PROGRESS },
      ],
    },
    {
      title: 'השקת קמפיין שיווקי לרבעון 2',
      description: 'תכנון והשקת קמפיין שיווקי חדש לרבעון השני של 2026.',
      flagged: false,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-04-01T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src04.id, createdById: u3.id,
      tagIds: [tOps.id],
      assignees: [
        { assigneeId: a2.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'סיכום ישיבת דירקטוריון Q4 2025',
      description: 'סיכום ותיעוד ההחלטות מישיבת הדירקטוריון.',
      flagged: false,
      creationType: TaskCreationType.AI,
      deadlineType: DeadlineType.DATE,
      dueDate: new Date('2026-01-15T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src05.id, createdById: u1.id,
      tagIds: [],
      assignees: [
        { assigneeId: a1.id, statusType: WorkspaceStatusType.COMPLETED },
      ],
    },
    {
      title: 'הטמעת מערכת ERP חדשה',
      description: 'ניהול תהליך הטמעת מערכת ERP חדשה בארגון. שלבים:\n1. בחירת ספק\n2. POC\n3. פיילוט\n4. הטמעה מלאה',
      flagged: true,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-06-30T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src06.id, createdById: u1.id,
      tagIds: [tBudget.id, tIT.id],
      assignees: [
        { assigneeId: a1.id, statusType: WorkspaceStatusType.NOT_STARTED },
        { assigneeId: a5.id, statusType: WorkspaceStatusType.NOT_STARTED },
        { assigneeId: a4.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'ביקורת פנימית - תהליכי רכש',
      description: 'ביצוע ביקורת פנימית על תהליכי הרכש בארגון.',
      flagged: false,
      creationType: TaskCreationType.AI_HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-01-31T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src07.id, createdById: u2.id,
      tagIds: [tBudget.id, tField.id],
      assignees: [
        { assigneeId: a5.id, statusType: WorkspaceStatusType.COMPLETED },
      ],
    },
    {
      title: 'שדרוג תשתיות שרתים',
      description: 'שדרוג תשתיות השרתים המרכזיים של הארגון.',
      flagged: true,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.IMMEDIATE,
      workspaceId: ws1.id, sourceId: src08.id, createdById: u2.id,
      tagIds: [tIT.id],
      assignees: [
        { assigneeId: a4.id, statusType: WorkspaceStatusType.IN_PROGRESS },
        { assigneeId: a5.id, statusType: WorkspaceStatusType.IN_PROGRESS },
      ],
    },
    {
      title: 'הכנת מצגת למשקיעים',
      description: 'הכנת מצגת עדכנית למפגש המשקיעים הקרוב.',
      flagged: false,
      creationType: TaskCreationType.AI,
      deadlineType: DeadlineType.DATE,
      dueDate: new Date('2026-03-15T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src09.id, createdById: u1.id,
      tagIds: [tBudget.id, tOps.id],
      assignees: [
        { assigneeId: a6.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'חידוש חוזה ספק תקשורת',
      description: 'ניהול מו"מ וחידוש חוזה מול ספק התקשורת.',
      flagged: false,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-02-10T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src10.id, createdById: u4.id,
      tagIds: [tBudget.id],
      assignees: [
        { assigneeId: a2.id, statusType: WorkspaceStatusType.COMPLETED },
      ],
    },
    {
      title: 'תכנית הדרכות עובדים Q1 2026',
      description: 'תכנון וביצוע תכנית הדרכות לרבעון הראשון.',
      flagged: false,
      creationType: TaskCreationType.AI_HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-03-31T00:00:00Z'),
      workspaceId: ws1.id, sourceId: src11.id, createdById: u3.id,
      tagIds: [tHR.id],
      assignees: [
        { assigneeId: a2.id, statusType: WorkspaceStatusType.IN_PROGRESS },
        { assigneeId: a3.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'בחינת מיזוג עם חברת אלפא',
      description: 'בחינה ראשונית של אפשרות מיזוג אסטרטגי.',
      flagged: false,
      creationType: TaskCreationType.AI,
      deadlineType: DeadlineType.ROLLING,
      workspaceId: ws1.id, sourceId: src12.id, createdById: u1.id,
      tagIds: [tBudget.id],
      assignees: [
        { assigneeId: a6.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'שדרוג React לגרסה 19',
      description: 'שדרוג ה-framework לגרסה האחרונה עם בדיקות רגרסיה.',
      flagged: true,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.DATE,
      dueDate: new Date('2026-03-01T00:00:00Z'),
      workspaceId: ws2.id, sourceId: src13.id, createdById: u2.id,
      tagIds: [tDev.id, tQA.id],
      assignees: [
        { assigneeId: a7.id, statusType: WorkspaceStatusType.IN_PROGRESS },
      ],
    },
    {
      title: 'כתיבת תיעוד API חדש',
      description: 'תיעוד כל ה-endpoints החדשים שנוספו ברבעון האחרון.',
      flagged: false,
      creationType: TaskCreationType.AI,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-03-10T00:00:00Z'),
      workspaceId: ws2.id, sourceId: src14.id, createdById: u2.id,
      tagIds: [tDev.id],
      assignees: [
        { assigneeId: a7.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'סקירת קוד - מודול תשלומים',
      description: 'ביצוע Code Review למודול התשלומים החדש לפני העלאה לפרודקשן.',
      flagged: true,
      creationType: TaskCreationType.AI_HUMAN,
      deadlineType: DeadlineType.IMMEDIATE,
      workspaceId: ws2.id, sourceId: src15.id, createdById: u2.id,
      tagIds: [tDev.id, tQA.id],
      assignees: [
        { assigneeId: a7.id, statusType: WorkspaceStatusType.IN_PROGRESS },
      ],
    },
    {
      title: 'הכנת חומרי שיווק לכנס',
      description: 'הכנת ברושורים, מצגות ודוכן לכנס הטכנולוגיה השנתי.',
      flagged: false,
      creationType: TaskCreationType.HUMAN,
      deadlineType: DeadlineType.ROLLING,
      dueDate: new Date('2026-03-20T00:00:00Z'),
      workspaceId: ws3.id, sourceId: src16.id, createdById: u3.id,
      tagIds: [],
      assignees: [
        { assigneeId: a8.id, statusType: WorkspaceStatusType.NOT_STARTED },
      ],
    },
    {
      title: 'סקר שביעות רצון לקוחות Q1',
      description: 'הפצת סקר לקוחות ועיבוד התוצאות.',
      flagged: false,
      creationType: TaskCreationType.AI_HUMAN,
      deadlineType: DeadlineType.DATE,
      dueDate: new Date('2026-02-15T00:00:00Z'),
      workspaceId: ws3.id, sourceId: src17.id, createdById: u3.id,
      tagIds: [],
      assignees: [
        { assigneeId: a8.id, statusType: WorkspaceStatusType.COMPLETED },
      ],
    },
  ];

  // Guard: every assignee must belong to the same workspace as its task.
  const assigneeWorkspace: Record<number, number> = {
    [a1.id]: ws1.id, [a2.id]: ws1.id, [a3.id]: ws1.id,
    [a4.id]: ws1.id, [a5.id]: ws1.id, [a6.id]: ws1.id,
    [a7.id]: ws2.id,
    [a8.id]: ws3.id,
  };
  for (const def of taskDefs) {
    for (const { assigneeId } of def.assignees) {
      if (assigneeWorkspace[assigneeId] !== def.workspaceId) {
        throw new Error(
          `Seed integrity error: assignee ${assigneeId} belongs to workspace ${assigneeWorkspace[assigneeId]} but task "${def.title}" is in workspace ${def.workspaceId}`,
        );
      }
    }
  }

  console.log('* Creating Tasks')
  // Mirrors what TaskService.reserveSerialIdsTx does at runtime: hand each task the next number
  // for its workspace, then leave Workspace.taskCounter at the highest one issued.
  const taskCounterByWorkspace: Record<number, number> = {};

  for (const def of taskDefs) {
    const serialId = (taskCounterByWorkspace[def.workspaceId] ?? 0) + 1;
    taskCounterByWorkspace[def.workspaceId] = serialId;

    await prisma.task.create({
      data: {
        serialId,
        title: def.title,
        description: def.description,
        flagged: def.flagged,
        creationType: def.creationType,
        deadlineType: def.deadlineType,
        ...(def.dueDate && { dueDate: def.dueDate }),
        workspaceId: def.workspaceId,
        sourceId: def.sourceId,
        statusId: statusIdByType[def.workspaceId][taskStatusType(def.assignees)],
        createdById: def.createdById,
        updatedById: def.createdById,
        ...(def.tagIds.length > 0 && { tags: { connect: def.tagIds.map((id) => ({ id })) } }),
        assigneeStatuses: {
          create: def.assignees.map(({ assigneeId, statusType }) => ({
            assigneeId,
            statusId: statusIdByType[def.workspaceId][statusType],
            createdById: def.createdById,
            updatedById: def.createdById,
            ...(def.assignees.length > 1 && { description: randomDesc() }),
          }))
        },
        history: {
          create: {
            action: HistoryAction.CREATE,
            field: 'task',
            value: def.title,
            workspaceId: def.workspaceId,
            userId: def.createdById,
          }
        }
      }
    });

  }

  // ── Overload: bulk-generated assignees + tasks in workspace 1 ──────────────
  // Uses createMany / raw inserts in chunks instead of per-row nested creates, otherwise 10k+ tasks take forever.
  let overloadAssigneeStatuses = 0;
  let overloadTagLinks = 0;
  let overloadAttachments = 0;
  let overloadSourceTagLinks = 0;

  if (overload) {
    console.log(`* Overload: ${overload.sources} sources, ${overload.assignees} assignees, ${overload.tasks} tasks (≤${overload.maxAssigneesPerTask} assignees each) in "${ws1.urlName}"`);
    console.time('* Overload');

    const ws1Users = [u1, u2, u3, u4, u5, u6];
    const ws1Tags = [tBudget, tHR, tIT, tOps, tField];
    const statusTypes = Object.values(WorkspaceStatusType);
    const creationTypes = Object.values(TaskCreationType);
    const deadlineTypes = Object.values(DeadlineType);
    const extractionStatuses = [...Object.values(ExtractionStatus), null];
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;

    const SOURCE_NAMES = ['ישיבת הנהלה', 'ישיבת דירקטוריון', 'דיון מצב', 'הערכת מצב', 'סיכום תרגיל', 'ועדת ביקורת', 'החלטת מפקד', 'פגישת תיאום'];
    const ATTACHMENT_EXTENSIONS = ['pdf', 'docx', 'pptx', 'xlsx'];

    const generatedSources: { id: number }[] = [];
    for (const [chunkIndex, batch] of chunk(Array.from({ length: overload.sources }, (_, i) => i), OVERLOAD_CHUNK_SIZE).entries()) {
      const created = await prisma.source.createManyAndReturn({
        data: batch.map((i) => {
          const createdById = pick(ws1Users).id;
          return {
            name: `${pick(SOURCE_NAMES)} #${i + 1}`,
            date: new Date(now - Math.random() * 180 * DAY),
            draft: Math.random() < 0.1,
            workspaceId: ws1.id,
            createdById,
            updatedById: createdById,
          };
        }),
        select: { id: true, createdById: true },
      });

      const attachmentRows = created.flatMap(({ id, createdById }) =>
        Array.from({ length: Math.floor(Math.random() * 3) }, (_, i) => {
          const ext = pick(ATTACHMENT_EXTENSIONS);
          return {
            key: `sources/overload-${id}-${i + 1}.${ext}`,
            name: `מסמך ${i + 1}.${ext}`,
            size: Math.floor(Math.random() * 5_000_000),
            extractionStatus: pick(extractionStatuses),
            visibleToAssignees: Math.random() < 0.5,
            sourceId: id,
            createdById,
            updatedById: createdById,
          };
        })
      );

      // Implicit m2m (Source ↔ Tag): "A" = sources.id, "B" = tags.id
      const sourceTagLinks = created.flatMap(({ id }) => sample(ws1Tags, Math.floor(Math.random() * 3)).map((tag) => [id, tag.id] as const));

      await Promise.all([
        attachmentRows.length > 0 && prisma.sourceAttachment.createMany({ data: attachmentRows }),
        sourceTagLinks.length > 0 && prisma.$executeRaw`
          INSERT INTO "_sources_tags" ("A", "B")
          SELECT * FROM UNNEST(${sourceTagLinks.map(([a]) => a)}::int[], ${sourceTagLinks.map(([, b]) => b)}::int[])`,
      ]);

      generatedSources.push(...created);
      overloadAttachments += attachmentRows.length;
      overloadSourceTagLinks += sourceTagLinks.length;
      console.log(`  - ${Math.min((chunkIndex + 1) * OVERLOAD_CHUNK_SIZE, overload.sources)}/${overload.sources} sources`);
    }

    const ws1Sources = [src01, src02, src03, src04, src05, src06, src07, src08, src09, src10, src11, src12, ...generatedSources];

    const generatedAssignees = await prisma.assignee.createManyAndReturn({
      data: Array.from({ length: overload.assignees }, (_, i) => ({
        name: `צוות עומס ${i + 1}`,
        color: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`,
        workspaceId: ws1.id,
        createdById: u1.id,
        updatedById: u1.id,
      })),
      select: { id: true },
    });

    const assigneeUserLinks = generatedAssignees.flatMap(({ id }) =>
      sample(ws1Users, 1 + Math.floor(Math.random() * 2)).map((user) => ({ assigneeId: id, userId: user.id }))
    );
    await prisma.assigneeUser.createMany({ data: assigneeUserLinks, skipDuplicates: true });

    const assigneePool = [a1, a2, a3, a4, a5, a6, ...generatedAssignees].map(({ id }) => id);

    for (const [chunkIndex, batch] of chunk(Array.from({ length: overload.tasks }, (_, i) => i), OVERLOAD_CHUNK_SIZE).entries()) {
      const defs = batch.map(() => {
        const serialId = (taskCounterByWorkspace[ws1.id] ?? 0) + 1;
        taskCounterByWorkspace[ws1.id] = serialId;

        const deadlineType = pick(deadlineTypes);
        const assignees = sample(assigneePool, 1 + Math.floor(Math.random() * overload.maxAssigneesPerTask))
          .map((assigneeId) => ({ assigneeId, statusType: pick(statusTypes) }));

        return {
          serialId,
          title: `משימת עומס #${serialId}`,
          description: pick(RANDOM_DESCRIPTIONS),
          flagged: Math.random() < 0.15,
          creationType: pick(creationTypes),
          deadlineType,
          dueDate: deadlineType === DeadlineType.IMMEDIATE ? null : new Date(now + (Math.random() * 180 - 90) * DAY),
          sourceId: pick(ws1Sources).id,
          createdById: pick(ws1Users).id,
          tagIds: sample(ws1Tags, Math.floor(Math.random() * 3)).map(({ id }) => id),
          assignees,
        };
      });

      const created = await prisma.task.createManyAndReturn({
        data: defs.map(({ tagIds, assignees, ...def }) => ({
          ...def,
          workspaceId: ws1.id,
          statusId: statusIdByType[ws1.id][taskStatusType(assignees)],
          updatedById: def.createdById,
        })),
        select: { id: true, serialId: true },
      });
      // Match back by serialId rather than trusting RETURNING order
      const taskIdBySerial = new Map(created.map(({ id, serialId }) => [serialId, id]));
      const withIds = defs.map((def) => ({ ...def, taskId: taskIdBySerial.get(def.serialId)! }));

      const assigneeStatusRows = withIds.flatMap(({ taskId, createdById, assignees }) =>
        assignees.map(({ assigneeId, statusType }) => ({
          taskId,
          assigneeId,
          statusId: statusIdByType[ws1.id][statusType],
          createdById,
          updatedById: createdById,
          ...(assignees.length > 1 && { description: pick(RANDOM_DESCRIPTIONS) }),
        }))
      );

      // Implicit m2m (Tag ↔ Task): "A" = tags.id, "B" = tasks.id
      const tagLinks = withIds.flatMap(({ taskId, tagIds }) => tagIds.map((tagId) => [tagId, taskId] as const));

      await Promise.all([
        prisma.assigneeTaskStatus.createMany({ data: assigneeStatusRows }),
        prisma.taskHistory.createMany({
          data: withIds.map(({ taskId, title, createdById }) => ({
            action: HistoryAction.CREATE,
            field: 'task',
            value: title,
            taskId,
            workspaceId: ws1.id,
            userId: createdById,
          })),
        }),
        tagLinks.length > 0 && prisma.$executeRaw`
          INSERT INTO "_tasks_tags" ("A", "B")
          SELECT * FROM UNNEST(${tagLinks.map(([a]) => a)}::int[], ${tagLinks.map(([, b]) => b)}::int[])`,
      ]);

      overloadAssigneeStatuses += assigneeStatusRows.length;
      overloadTagLinks += tagLinks.length;
      console.log(`  - ${Math.min((chunkIndex + 1) * OVERLOAD_CHUNK_SIZE, overload.tasks)}/${overload.tasks} tasks`);
    }

    console.timeEnd('* Overload');
  }

  await Promise.all(
    Object.entries(taskCounterByWorkspace).map(([workspaceId, taskCounter]) =>
      prisma.workspace.update({
        where: { id: Number(workspaceId) },
        data: { taskCounter }
      })
    )
  );

  const totalAssigneeStatuses = taskDefs.reduce((s, d) => s + d.assignees.length, 0);
  console.log(`✅ Done — seeded:
  • 12 users
  • 1 pikud, 3 workspaces, 9 workspace statuses
  • 8 assignees, ${taskDefs.reduce((s, d) => s + (d.tagIds?.length ?? 0), 0)} tag links
  • 7 tags, 17 sources, ${attachmentDefs.length} source attachments
  • 17 tasks with ${totalAssigneeStatuses} assignee statuses and history entries${overload ? `
  • overload: ${overload.sources} sources with ${overloadAttachments} attachments and ${overloadSourceTagLinks} tag links
  • overload: ${overload.assignees} assignees, ${overload.tasks} tasks with ${overloadAssigneeStatuses} assignee statuses, ${overloadTagLinks} tag links` : ''}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
