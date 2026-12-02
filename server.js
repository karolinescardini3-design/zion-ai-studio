import express from "express";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
const app=express();
app.use(express.json({limit:"128kb"}));
const base="https://api.vidogrid.ai/uapi/v1";
async function api(path,form){
 const response=await fetch(base+path,{method:form?"POST":"GET",headers:{"x-api-key":process.env.VIDOGRID_API_KEY},body:form,signal:AbortSignal.timeout(30000),redirect:"error"});
 if(!response.ok) throw new Error("VidoGrid HTTP "+response.status);
 return await response.json();
}
function output(data){return {content:[{type:"text",text:JSON.stringify(data)}]};}
function server(){
 const s=new McpServer({name:"zion-ai-studio",version:"0.1.0"});
 s.registerTool("account",{description:"Consult VidoGrid account and remaining credits",annotations:{readOnlyHint:true},inputSchema:{}},async()=>output(await api("/account")));
 s.registerTool("video_status",{description:"Check a queued video by UUID",annotations:{readOnlyHint:true},inputSchema:{uuid:z.string().uuid()}},async({uuid})=>output(await api("/history/"+encodeURIComponent(uuid))));
 s.registerTool("generate_video",{description:"Queue a paid VidoGrid video generation. Requires explicit user approval of credit consumption.",annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},inputSchema:{prompt:z.string().min(1).max(10000),model:z.enum(["veo-3.1","veo-3.1-fast"]),aspect_ratio:z.enum(["9:16","16:9"]),confirm_credit_use:z.literal(true)}},async({prompt,model,aspect_ratio})=>{
 const f=new FormData(); for(const [k,v] of Object.entries({prompt,model,aspect_ratio,resolution:"720p"}))f.set(k,v);
 return output(await api("/video-gen/veo",f));
 });
 return s;
}
app.get("/health",(_,res)=>res.json({status:"ok"}));
app.all("/mcp",async(req,res)=>{
 const secret=process.env.MCP_ACCESS_TOKEN;
 const got=Buffer.from(req.headers.authorization||"");
 const expected=Buffer.from("Bearer "+(secret||""));
 if(!secret||!process.env.VIDOGRID_API_KEY||got.length!==expected.length||!timingSafeEqual(got,expected))return res.status(401).json({error:"unauthorized"});
 if(req.method!=="POST")return res.status(405).end();
 const s=server();const t=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
 res.on("close",()=>{void t.close();void s.close();});
 try{await s.connect(t);await t.handleRequest(req,res,req.body);}catch(e){if(!res.headersSent)res.status(500).json({error:"MCP request failed"});}
});
app.listen(Number(process.env.PORT||3000),"0.0.0.0");
