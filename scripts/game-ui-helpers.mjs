// Hints are transient. Replay the current instruction before reading it.
export async function currentGameHint(page){
 const replay=page.getByRole('button',{name:'操作提示',exact:true});
 if(!await replay.count())return '';
 await replay.click();
 return page.locator('[data-notice-key="hint"]>span').innerText();
}
export async function lastGameLog(page){
 const opened=await page.locator('.log-panel').count();
 if(!opened)await page.locator('.log-tab').click();
 const text=await page.locator('.log-list>li').last().innerText();
 if(!opened)await page.getByRole('button',{name:'收起战报',exact:true}).click();
 return text;
}
