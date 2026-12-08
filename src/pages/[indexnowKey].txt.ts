/**
 * IndexNow 验证文件：/<INDEXNOW_KEY>.txt
 * 仅当构建环境提供 INDEXNOW_KEY（8–128 位字母数字或短横线）时生成；否则不生成任何文件。
 */
import type { APIRoute, GetStaticPaths } from 'astro';

export const getStaticPaths: GetStaticPaths = () => {
  const key = process.env.INDEXNOW_KEY ?? '';
  return /^[A-Za-z0-9-]{8,128}$/.test(key) ? [{ params: { indexnowKey: key } }] : [];
};

export const GET: APIRoute = ({ params }) =>
  new Response(params.indexnowKey ?? '', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
