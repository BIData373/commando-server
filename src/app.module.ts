import { MiddlewareConsumer, Module, NestModule, RequestMethod, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { LoggerModule } from 'pino-nestjs';
import { PrettyOptions } from 'pino-pretty';
import { envFilePath, isDev, serverPrefix } from './common/consts/env';
import { excludedLogHeaders } from './common/consts/headers';
import { forbiddenExceptionFactory } from './common/functions/transform';
import { BIGuard } from './common/guards/bi.guard';
import { AddUserToContextInterceptor } from './common/interceptors/add-user-to-context.interceptor';
import { AuthMiddleware } from './common/middleware/auth.middleware';
import { WritableQueryMiddleware } from './common/middleware/writable-query.middleware';
import { PrismaModule } from './common/prisma.module';
import { ArchivedUserAssigneeTaskModule } from './entities/archived-user-assignee-task/archived-user-assignee-task.module';
import { ArchivedWorkspaceAssigneeModule } from './entities/archived-workspace-assignee-task/archived-workspace-assignee-task.module';
import { AssigneeGroupModule } from './entities/assignee-group/assignee-group.module';
import { AssigneeTaskStatusModule } from './entities/assignee-task-status/assignee-task-status.module';
import { AssigneeModule } from './entities/assignee/assignee.module';
import { MessageModule } from './entities/message/message.module';
import { PermissionModule } from './entities/permission/permission.module';
import { PikudModule } from './entities/pikud/pikud.module';
import { SourceAttachmentModule } from './entities/source-attachment/source-attachment.module';
import { SourceModule } from './entities/source/source.module';
import { ssoParamsRoute } from './entities/sso/sso.controller';
import { SsoModule } from './entities/sso/sso.module';
import { TagModule } from './entities/tag/tag.module';
import { TaskHistoryModule } from './entities/task-history/task-history.module';
import { TaskModule } from './entities/task/task.module';
import { UserViewModule } from './entities/user-views/user-view.module';
import { UserViewedTasksModule } from './entities/user-viewed-tasks/user-viewed-tasks.module';
import { UserWorkspaceVisitsModule } from './entities/user-workspace-visits/user-workspace-visits.module';
import { UserModule } from './entities/user/user.module';
import { WorkspaceRequestsModule } from './entities/workspace-requests/workspace-requests.module';
import { WorkspaceStatusModule } from './entities/workspace-status/workspace-status.module';
import { WorkspaceModule } from './entities/workspace/workspace.module';
import { SocketModule } from './socket/socket.module';
import { TaskRunnerModule } from './task-runner/task-runner.module';

// FIX Move to env
export const openApiRoute = 'open-api'

// FIX Add POST recover endpoints for all entities with deletedAt
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath }),
    LoggerModule.forRoot({
      forRoutes: [{ path: '{*path}', method: RequestMethod.ALL }],
      pinoHttp: {
        redact: { paths: excludedLogHeaders, remove: true, },
        transport: isDev
          ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              hideObject: true,
              singleLine: false,
              messageFormat: '{req.method} {req.url} {res.statusCode} {msg}'
            } as PrettyOptions,
          }
          : undefined,
      },
    }),
    PrismaModule,
    TaskRunnerModule,
    PikudModule,
    WorkspaceModule,
    WorkspaceRequestsModule,
    TagModule,
    SourceModule,
    SourceAttachmentModule,
    TaskModule,
    WorkspaceStatusModule,
    AssigneeModule,
    AssigneeGroupModule,
    UserModule,
    AssigneeTaskStatusModule,
    PermissionModule,
    MessageModule,
    TaskHistoryModule,
    SocketModule,
    ArchivedUserAssigneeTaskModule,
    ArchivedWorkspaceAssigneeModule,
    UserViewModule,
    UserViewedTasksModule,
    UserWorkspaceVisitsModule,
    SsoModule,
  ],
  providers: [
    BIGuard,
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        stopAtFirstError: true,
        transform: true,
        validateCustomDecorators: true,
        exceptionFactory: forbiddenExceptionFactory
      })
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AddUserToContextInterceptor
    },
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(WritableQueryMiddleware, AuthMiddleware)
      .exclude(...[openApiRoute, `${openApiRoute}/{*path}`, ssoParamsRoute].map(route => `${serverPrefix}/${route}`))
      .forRoutes('{*path}');
  }
}
