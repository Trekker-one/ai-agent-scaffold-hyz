package cn.bugstack.ai.domain.agent.service.armory.matter.mcp.client;

import cn.bugstack.ai.domain.agent.model.valobj.AiAgentConfigTableVO;
import cn.bugstack.ai.types.enums.ResponseCode;
import cn.bugstack.ai.types.exception.AppException;
import org.springframework.ai.tool.ToolCallback;

/**
 * MCP 工具创建责任链处理器。
 */
public abstract class AbstractToolMcpCreateService implements TooMcpCreateService {

    private TooMcpCreateService next;

    @Override
    public final ToolCallback[] buildToolCallback(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp) throws Exception {
        if (supports(toolMcp)) {
            return doBuildToolCallback(toolMcp);
        }

        if (null != next) {
            return next.buildToolCallback(toolMcp);
        }

        throw new AppException(ResponseCode.NOT_FOUND_METHOD.getCode(), ResponseCode.NOT_FOUND_METHOD.getInfo());
    }

    /**
     * 设置责任链中的下一个处理器。
     */
    public final void setNext(TooMcpCreateService next) {
        this.next = next;
    }

    /**
     * 判断当前处理器是否支持该 MCP 配置。
     */
    protected abstract boolean supports(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp);

    /**
     * 由匹配到的处理器创建工具回调。
     */
    protected abstract ToolCallback[] doBuildToolCallback(AiAgentConfigTableVO.Module.ChatModel.ToolMcp toolMcp) throws Exception;

}
