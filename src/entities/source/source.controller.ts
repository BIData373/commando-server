import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { TransformPlainToInstance } from 'class-transformer';
import { Request } from 'express';
import { memoryStorage } from 'multer';
import { fileUploadLimitBytes } from '../../common/consts/env';
import { AddUserToContextInterceptor } from '../../common/interceptors/add-user-to-context.interceptor';
import { CopyDtosInRequest } from '../../common/interceptors/copy-dtos-in-request.interceptor';
import { GetManagerWorkspaceIdFieldDto, GetViewerWorkspaceIdFieldDto } from '../workspace/dto/request/get-workspace-id-field.dto';
import { CreateSourceDto } from './dto/request/create-source.dto';
import { ExtractSourceDto } from './dto/request/extract-source.dto';
import { GetAIExtractionCallbackDto } from './dto/request/get-ai-extraction-callback.dto';
import { GetManagerSourceIdDto, GetViewerSourceIdDto } from './dto/request/get-source-id.dto';
import { PublishSourceTasksDto } from './dto/request/publish-source-tasks.dto';
import { UpdateSourceDto } from './dto/request/update-source.dto';
import { SourceWithTaskCountsDto } from './dto/response/source-with-task-counts.dto';
import { SourceWithTasksDto } from './dto/response/source-with-tasks.dto';
import { SourceService } from './source.service';

// FileInterceptor (multer) replaces req.body with a new object when it parses multipart data, which wipes out
// the context.user set by the global AddUserToContextInterceptor, so routes using FileInterceptor (create) run AddUserToContextInterceptor again after it.
@Controller('source')
export class SourceController {
  constructor(private readonly sourceService: SourceService) { }

  @ApiOperation({ operationId: 'createSource' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateSourceDto })
  @UseInterceptors(
    FileInterceptor('attachment', {
      storage: memoryStorage(),
      limits: { fileSize: fileUploadLimitBytes }
    }),
    AddUserToContextInterceptor,
    CopyDtosInRequest<CreateSourceDto, CreateSourceDto>({
      from: 'body.workspaceId',
      to: 'body.tasks[].assignees[].context.workspaceId',
      dto: GetManagerWorkspaceIdFieldDto
    })
  )
  @Post()
  @ApiCreatedResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async create(
    @Req() { user }: Request,
    @Body() dto: CreateSourceDto,
    @UploadedFile() file?: Express.Multer.File
  ) {
    return await this.sourceService.create(dto, user.id, file);
  }

  @ApiOperation({ operationId: 'listSources' })
  @ApiQuery({ type: GetViewerWorkspaceIdFieldDto })
  @Get()
  @ApiOkResponse({ type: [SourceWithTaskCountsDto] })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async findAll(
    @Query() { workspaceId }: GetViewerWorkspaceIdFieldDto
  ) {
    return await this.sourceService.findInWorkspace(workspaceId);
  }

  @ApiOperation({ operationId: 'getSource' })
  @ApiParam({ name: 'id', type: Number })
  @Get(':id')
  @ApiOkResponse({ type: SourceWithTasksDto })
  @TransformPlainToInstance(SourceWithTasksDto)
  async findOne(
    @Param() { id, context: { user } }: GetViewerSourceIdDto
  ) {
    return await this.sourceService.findOne(id, user);
  }

  // The source with the drafts of its extraction, which only a manager reviews
  @ApiOperation({ operationId: 'getSourceReview' })
  @ApiParam({ name: 'id', type: Number })
  @Get(':id/review')
  @ApiOkResponse({ type: SourceWithTasksDto })
  @TransformPlainToInstance(SourceWithTasksDto)
  async findOneForReview(
    @Param() { id, context: { user } }: GetManagerSourceIdDto
  ) {
    return await this.sourceService.findOne(id, user, true);
  }

  @ApiOperation({ operationId: 'updateSource' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: UpdateSourceDto })
  @Put(':id')
  @ApiOkResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async update(
    @Req() { user }: Request,
    @Param() { context: { source } }: GetManagerSourceIdDto,
    @Body() dto: UpdateSourceDto
  ) {
    return await this.sourceService.update(source, dto, user.id);
  }

  @ApiOperation({ operationId: 'deleteSource' })
  @ApiParam({ name: 'id', type: Number })
  @Delete(':id')
  @ApiOkResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async remove(
    @Req() { user }: Request,
    @Param() { id }: GetManagerSourceIdDto
  ) {
    return await this.sourceService.remove(id, user.id);
  }

  @ApiOperation({ operationId: 'extractSource' })
  @ApiParam({ name: 'id', type: Number })
  @ApiParam({ name: 'attachmentId', type: Number })
  @Post(':id/extract/:attachmentId')
  @ApiCreatedResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async extract(
    @Param() { context: { source, sourceAttachment } }: ExtractSourceDto
  ) {
    return await this.sourceService.extract(source, sourceAttachment);
  }

  @ApiOperation({ operationId: 'publishSourceTasks' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: PublishSourceTasksDto })
  @UseInterceptors(
    CopyDtosInRequest<PublishSourceTasksDto, GetManagerSourceIdDto>({ from: 'params.id', to: 'body.context.source', dto: GetManagerSourceIdDto })
  )
  @Post(':id/publish')
  @ApiCreatedResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async publishTasks(
    @Req() { user }: Request,
    @Param() { context: { source } }: GetManagerSourceIdDto,
    @Body() dto: PublishSourceTasksDto
  ) {
    return await this.sourceService.publishTasks(source, dto, user.id);
  }

  @ApiOperation({ operationId: 'discardSourceExtraction' })
  @ApiParam({ name: 'id', type: Number })
  @ApiParam({ name: 'attachmentId', type: Number })
  @Delete(':id/extract/:attachmentId')
  @ApiOkResponse({ type: SourceWithTaskCountsDto })
  @TransformPlainToInstance(SourceWithTaskCountsDto)
  async discardExtraction(
    @Param() { context: { source, sourceAttachment } }: ExtractSourceDto
  ) {
    return await this.sourceService.discardExtraction(source, sourceAttachment);
  }

  @ApiOperation({ operationId: 'aiExtractionCallback' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: GetAIExtractionCallbackDto })
  @UseInterceptors(
    CopyDtosInRequest<GetAIExtractionCallbackDto, GetManagerSourceIdDto>({ from: 'params.id', to: 'body.context.source', dto: GetManagerSourceIdDto })
  )
  @Post(':id/ai-result')
  @ApiCreatedResponse({ type: SourceWithTasksDto })
  @TransformPlainToInstance(SourceWithTasksDto)
  async aiCallback(
    @Param() { context: { source } }: GetManagerSourceIdDto,
    @Body() dto: GetAIExtractionCallbackDto
  ) {
    return await this.sourceService.processAiResult(source, dto);
  }
}
