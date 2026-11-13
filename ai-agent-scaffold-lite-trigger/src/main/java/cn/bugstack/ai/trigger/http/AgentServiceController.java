package cn.bugstack.ai.trigger.http;

import cn.bugstack.ai.api.IAgentService;
import cn.bugstack.ai.api.dto.*;
import cn.bugstack.ai.api.response.Response;
import cn.bugstack.ai.domain.agent.model.valobj.AiAgentConfigTableVO;
import cn.bugstack.ai.domain.agent.service.IChatService;
import cn.bugstack.ai.types.enums.ResponseCode;
import cn.bugstack.ai.types.exception.AppException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.http.MediaType;
import io.reactivex.rxjava3.core.Flowable;

import javax.annotation.Resource;
import java.util.List;
import java.util.stream.Collectors;

/**
 *
 * Origin author: xiaofuge bugstack.cn @小傅哥
 * Modified and maintained by: huangyuzhe
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/")
@CrossOrigin(origins = "*")
public class AgentServiceController implements IAgentService {

    @Resource
    private IChatService chatService;

    /**
     * 查询智能体配置列表
     *
     * <p>HTTP：GET /api/v1/query_ai_agent_config_list
     *
     * <p>curl：
     * <pre>
     * curl -X GET 'https://localhost:8901/api/v1/query_ai_agent_config_list'
     * </pre>
     *
     * <p>成功响应示例：
     * <pre>
     * {
     *   "code": "0000",
     *   "info": "成功",
     *   "data": [
     *     {
     *       "agentId": "100003",
     *       "agentName": "单一智能体",
     *       "agentDesc": "单一智能体"
     *     }
     *   ]
     * }
     * </pre>
     */
    @RequestMapping(value = "query_ai_agent_config_list", method = RequestMethod.GET)
    @Override
    public Response<List<AiAgentConfigResponseDTO>> queryAiAgentConfigList() {
        try {
            log.info("查询智能体配置列表");

            List<AiAgentConfigTableVO.Agent> agentConfigs = chatService.queryAiAgentConfigList();

            List<AiAgentConfigResponseDTO> responseDTOS = agentConfigs.stream().map(agentConfig -> {
                AiAgentConfigResponseDTO responseDTO = new AiAgentConfigResponseDTO();
                responseDTO.setAgentId(agentConfig.getAgentId());
                responseDTO.setAgentName(agentConfig.getAgentName());
                responseDTO.setAgentDesc(agentConfig.getAgentDesc());
                return responseDTO;
            }).collect(Collectors.toList());

            return Response.<List<AiAgentConfigResponseDTO>>builder()
                    .code(ResponseCode.SUCCESS.getCode())
                    .info(ResponseCode.SUCCESS.getInfo())
                    .data(responseDTOS)
                    .build();

        } catch (AppException e) {
            log.error("查询智能体配置列表异常", e);
            return Response.<List<AiAgentConfigResponseDTO>>builder()
                    .code(e.getCode())
                    .info(e.getInfo())
                    .build();
        } catch (Exception e) {
            log.error("查询智能体配置列表失败", e);
            return Response.<List<AiAgentConfigResponseDTO>>builder()
                    .code(ResponseCode.UN_ERROR.getCode())
                    .info(ResponseCode.UN_ERROR.getInfo())
                    .build();
        }
    }

    /**
     * 创建会话
     *
     * <p>HTTP：GET /api/v1/create_session
     *
     * <p>请求体：{@link CreateSessionRequestDTO}，字段：agentId、userId
     *
     * <p>curl：
     * <pre>
     * curl -X GET 'https://localhost:8901/api/v1/create_session' \
     *   -H 'Content-Type: application/json' \
     *   -d '{"agentId":"100003","userId":"xfg"}'
     * </pre>
     *
     * <p>成功响应示例：
     * <pre>
     * {
     *   "code": "0000",
     *   "info": "成功",
     *   "data": {
     *     "sessionId": "4d44e3d0-4caf-40cb-9fb8-1e07d7c5a830"
     *   }
     * }
     * </pre>
     */
    @RequestMapping(value = "create_session", method = RequestMethod.POST)
    @Override
    public Response<CreateSessionResponseDTO> createSession(@RequestBody CreateSessionRequestDTO requestDTO) {
        try {
            log.info("创建会话 agentId:{} userId:{}", requestDTO.getAgentId(), requestDTO.getUserId());
            String sessionId = chatService.createSession(requestDTO.getAgentId(), requestDTO.getUserId());

            CreateSessionResponseDTO responseDTO = new CreateSessionResponseDTO();
            responseDTO.setSessionId(sessionId);

            return Response.<CreateSessionResponseDTO>builder()
                    .code(ResponseCode.SUCCESS.getCode())
                    .info(ResponseCode.SUCCESS.getInfo())
                    .data(responseDTO)
                    .build();
        } catch (AppException e) {
            log.error("查询智能体配置列表异常", e);
            return Response.<CreateSessionResponseDTO>builder()
                    .code(e.getCode())
                    .info(e.getInfo())
                    .build();
        } catch (Exception e) {
            log.error("创建会话失败 agentId:{} userId:{}", requestDTO.getAgentId(), requestDTO.getUserId(), e);
            return Response.<CreateSessionResponseDTO>builder()
                    .code(ResponseCode.UN_ERROR.getCode())
                    .info(ResponseCode.UN_ERROR.getInfo())
                    .build();
        }
    }

    @RequestMapping(value = "create_session", method = RequestMethod.GET)
    public Response<CreateSessionResponseDTO> createSession(@RequestParam("agentId") String agentId, @RequestParam("userId") String userId) {
        CreateSessionRequestDTO requestDTO = new CreateSessionRequestDTO();
        requestDTO.setAgentId(agentId);
        requestDTO.setUserId(userId);
        return createSession(requestDTO);
    }

    /**
     * 智能体对话（非流式）
     *
     * <p>HTTP：POST /api/v1/chat
     *
     * <p>请求体：{@link ChatRequestDTO}，字段：agentId、userId、sessionId（可空）、message
     *
     * <p>说明：sessionId 为空时，接口内部会自动创建会话并继续对话。
     *
     * <p>curl：
     * <pre>
     * curl -X POST 'https://localhost:8901/api/v1/chat' \
     *   -H 'Content-Type: application/json' \
     *   -d '{"agentId":"100003","userId":"xfg","sessionId":"","message":"你可以做什么"}'
     * </pre>
     *
     * <p>成功响应示例：
     * <pre>
     * {
     *   "code": "0000",
     *   "info": "成功",
     *   "data": {
     *     "content": "..."
     *   }
     * }
     * </pre>
     */
    @RequestMapping(value = "chat", method = RequestMethod.POST)
    @Override
    public Response<ChatResponseDTO> chat(@RequestBody ChatRequestDTO requestDTO) {
        try {
            log.info("智能体对话 agentId:{} userId:{}", requestDTO.getAgentId(), requestDTO.getUserId());
            log.info("sessionID: {}", requestDTO.getSessionId());
            String sessionId = requestDTO.getSessionId();
            if (sessionId == null || sessionId.isEmpty()) {
                sessionId = chatService.createSession(requestDTO.getAgentId(), requestDTO.getUserId());
            }

            List<String> messages = chatService.handleMessage(requestDTO.getAgentId(), requestDTO.getUserId(), sessionId, requestDTO.getMessage());

            ChatResponseDTO responseDTO = new ChatResponseDTO();
            responseDTO.setContent(String.join("\n", messages));

            return Response.<ChatResponseDTO>builder()
                    .code(ResponseCode.SUCCESS.getCode())
                    .info(ResponseCode.SUCCESS.getInfo())
                    .data(responseDTO)
                    .build();
        } catch (AppException e) {
            log.error("智能体对话异常", e);
            return Response.<ChatResponseDTO>builder()
                    .code(e.getCode())
                    .info(e.getInfo())
                    .build();
        } catch (Exception e) {
            log.error("智能体对话败 agentId:{} userId:{}", requestDTO.getAgentId(), requestDTO.getUserId(), e);
            return Response.<ChatResponseDTO>builder()
                    .code(ResponseCode.UN_ERROR.getCode())
                    .info(ResponseCode.UN_ERROR.getInfo())
                    .build();
        }
    }

    /**
     * 智能体对话（流式）
     *
     * <p>HTTP：POST /api/v1/chat_stream
     *
     * <p>请求体：{@link ChatRequestDTO}，字段：agentId、userId、sessionId、message
     *
     * <p>说明：流式输出会不断写入响应体内容，客户端建议使用不缓存输出的方式读取（curl 使用 -N）。
     *
     * <p>curl：
     * <pre>
     * curl -N -X POST 'https://localhost:8901/api/v1/chat_stream' \
     *   -H 'Content-Type: application/json' \
     *   -H 'Accept: text/event-stream' \
     *   -d '{"agentId":"100003","userId":"xfg","sessionId":"cea731dc-37a9-42e9-936b-0094b1b74ceb","message":"你可以做什么"}'
     * </pre>
     */
    @RequestMapping(value = "chat_stream", method = RequestMethod.POST, produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Override
    public SseEmitter chatStream(@RequestBody ChatRequestDTO requestDTO) {
        ChatSseEmitter emitter = new ChatSseEmitter();
        emitter.start(Flowable.defer(() -> {
            if (requestDTO.getAgentId() == null || requestDTO.getAgentId().isBlank()
                    || requestDTO.getUserId() == null || requestDTO.getUserId().isBlank()
                    || requestDTO.getMessage() == null || requestDTO.getMessage().isBlank()) {
                return Flowable.error(new IllegalArgumentException("请选择智能体并输入问题。"));
            }
            String sessionId = requestDTO.getSessionId();
            if (sessionId == null || sessionId.isBlank()) {
                sessionId = chatService.createSession(requestDTO.getAgentId(), requestDTO.getUserId());
            }
            return chatService.handleMessageStream(requestDTO.getAgentId(), requestDTO.getUserId(), sessionId, requestDTO.getMessage());
        }));
        return emitter;
    }

}
