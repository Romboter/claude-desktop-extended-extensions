// Stand-in written for this test. Not application code.
class Engine{
  async checkAndArchive(a,o,c,l){let f=c?"inactive":"pr";try{let d=this.ownPrBindings(a.prs),m=null,h=!1,_;
    if(d.length>1){this.prCheckedAt.set(a.sessionId,o);return}if(m=d.length>0&&d[0].state,!m){if(!n.u(m))return;let r=this.holdReason(a,u);return r}
    if(!_&&g?.bindings===k(d)&&o-g.at<6e4)return;if(!h){if(!this.takesShare(a.sessionId))return}
    if(e){if(c){this.noPrAnswer.delete(a.sessionId)}}let v=await i.n(a.worktreePath,[a],{timeoutMs:q,classifyDirt:!0});return v}finally{}}
  async sweep(t=!1){if(this.sweeping)return;for(let a of this.all())await this.checkAndArchive(a,t,!1,l)}
  reopen(t,u){if(u.length>0)return this.answered(t.sessionId,"close"),this.reopenSeen.set(t.sessionId,1)}
  enabled(a){return this.sessionAutoArchiveOnPrClose(a.sessionId)??e.rfn("ccAutoArchiveOnPrClose")}
}
