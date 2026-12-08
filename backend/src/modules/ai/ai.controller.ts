import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';
import { AllowWithoutConsent } from '../legal/allow-without-consent.decorator';
import { AiChatAccessGuard, AiChatFeatureGuard } from './ai-chat.guards';
import { AiChatService } from './ai-chat.service';
import { AiChatJsonSink, AiChatSseSink } from './ai-chat.sink';
import { AiService } from './ai.service';
import { AiChatAnswerDto, AiChatRequestDto } from './dto/ai-chat.dto';
import {
  AiConversationPageDto,
  AiCursorQueryDto,
  AiMessageListQueryDto,
  AiFeedbackSavedDto,
  AiMessagePageDto,
  AiSettingsDto,
  AiStatusDto,
  SaveAiFeedbackDto,
} from './dto/ai.dto';

type AuthenticatedRequest = Request & { user: { id: number } };

/**
 * M7.4c3: status and chat history (chat-spec §1.2 exception). JWT and
 * ownership only: a learner reads and deletes their own history whatever the
 * feature flag, their access or the kill switch say.
 */
@Controller('ai')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  @ApiEnvelope(AiStatusDto)
  status(@Req() request: AuthenticatedRequest): Promise<AiStatusDto> {
    return this.ai.status(request.user.id);
  }

  @Get('conversations')
  @ApiEnvelope(AiConversationPageDto)
  listConversations(
    @Req() request: AuthenticatedRequest,
    @Query() query: AiCursorQueryDto,
  ): Promise<AiConversationPageDto> {
    return this.ai.listConversations(request.user.id, query);
  }

  @Get('conversations/:id/messages')
  @ApiEnvelope(AiMessagePageDto)
  listMessages(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) conversationId: number,
    @Query() query: AiMessageListQueryDto,
  ): Promise<AiMessagePageDto> {
    return this.ai.listMessages(request.user.id, conversationId, query);
  }

  // Deleting the own history never waits for consent (chat-spec §1.2).
  @Delete('conversations/:id')
  @AllowWithoutConsent()
  deleteConversation(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) conversationId: number,
  ): Promise<void> {
    return this.ai.deleteConversation(request.user.id, conversationId);
  }

  @Delete('conversations')
  @AllowWithoutConsent()
  deleteAllConversations(@Req() request: AuthenticatedRequest): Promise<void> {
    return this.ai.deleteAllConversations(request.user.id);
  }
}

/**
 * M7.4c3: routes that need the chat itself, in the order of chat-spec §1.2:
 * feature flag (404 before authentication), JWT, then the access grant.
 */
@Controller('ai')
@UseGuards(AiChatFeatureGuard, JwtAuthGuard, AiChatAccessGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class AiChatController {
  constructor(
    private readonly ai: AiService,
    private readonly chatService: AiChatService,
  ) {}

  /**
   * Sends one message (chat-spec §6.1). `Accept: text/event-stream` gets the
   * events `meta`, `delta`, `citations`, `done` or `error`; anything else one
   * JSON envelope with the same content.
   */
  @Post('chat')
  @HttpCode(200)
  @ApiBody({ type: AiChatRequestDto })
  @ApiEnvelope(AiChatAnswerDto)
  async chat(
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
    // Typed `unknown` so the global pipe leaves it alone: the service validates
    // it after the replay and the kill switch (chat-spec §1.2 rows 4 to 6).
    @Body() body: unknown,
  ): Promise<void> {
    // Lets go of rag-api when the learner goes away (§4: not refunded).
    const gone = new AbortController();
    response.on('close', () => {
      if (!response.writableEnded) gone.abort();
    });
    // The socket may have closed while the guards ran, before the listener.
    if (response.destroyed || request.socket.destroyed) gone.abort();
    const sink = request.headers.accept?.includes('text/event-stream')
      ? new AiChatSseSink(response)
      : new AiChatJsonSink();
    try {
      await this.chatService.chat(request.user.id, body, sink, gone.signal);
      sink.end(request, response);
    } finally {
      // A stream that started is ended whatever was thrown; before the headers
      // the exception filter writes the error envelope.
      if (response.headersSent && !response.writableEnded) response.end();
    }
  }

  @Post('messages/:id/feedback')
  @ApiEnvelope(AiFeedbackSavedDto)
  saveFeedback(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) messageId: number,
    @Body() dto: SaveAiFeedbackDto,
  ): Promise<AiFeedbackSavedDto> {
    return this.ai.saveFeedback(request.user.id, messageId, dto);
  }

  @Put('settings')
  @ApiEnvelope(AiSettingsDto)
  updateSettings(
    @Req() request: AuthenticatedRequest,
    @Body() dto: AiSettingsDto,
  ): Promise<AiSettingsDto> {
    return this.ai.updateSettings(request.user.id, dto);
  }
}
