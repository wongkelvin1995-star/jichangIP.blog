/** 未定义的 /api/* 路径统一返回 404 JSON（不做任何代理转发） */
import { apiError } from '../../src/lib/server/api';

export const onRequest: PagesFunction = () => apiError(404, 'not_found', '接口不存在');
