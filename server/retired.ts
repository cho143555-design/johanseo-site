// Obsolete submission and storage services have no access to student data.
Deno.serve(() => Response.json({ok:false,error:"학생 앱에서 로그인한 뒤 이용해 주세요."},{
  status:410, headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":"*"}
}));
