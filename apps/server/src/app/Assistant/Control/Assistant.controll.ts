import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import {
  CreateConversationInput, RenameConversationInput, SendAssistantMessageInput,
  createConversationSchema, renameConversationSchema, sendAssistantMessageSchema,
} from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { AssistantService } from '../Service/Assistant.servise';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly service: AssistantService) {}

  @Get('status')
  status() {
    return this.service.status();
  }

  @Get('conversations')
  list() {
    return this.service.listConversations();
  }

  @Post('conversations')
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createConversationSchema)) body: CreateConversationInput) {
    return this.service.createConversation(body);
  }

  @Patch('conversations/:id')
  @HttpCode(204)
  rename(@Param('id', ParseIntPipe) id: number, @Body(new JoiValidationPipe(renameConversationSchema)) body: RenameConversationInput) {
    return this.service.rename(id, body);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Get('conversations/:id/messages')
  messages(@Param('id', ParseIntPipe) id: number) {
    return this.service.listMessages(id);
  }

  @Post('conversations/:id/messages')
  @HttpCode(201)
  send(@Param('id', ParseIntPipe) id: number, @Body(new JoiValidationPipe(sendAssistantMessageSchema)) body: SendAssistantMessageInput) {
    return this.service.send(id, body);
  }
}
