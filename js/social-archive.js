document.addEventListener("DOMContentLoaded",()=>{const u=document.getElementById("social-post-grid"),p=document.getElementById("social-summary-grid"),n=document.getElementById("social-empty-state"),i=document.getElementById("social-archive-meta");if(!u||!p||!n)return;const g=document.querySelectorAll("[data-social-platform]"),f=document.querySelectorAll("[data-social-kind]"),c={platform:"all",kind:"post",posts:[]},$={published:"Published"},k={"book-fit-call":"Book Fit Call","start-diagnostic-review":"Start Diagnostic Review","download-checklist":"Download Checklist"},L={post:"Post",repost:"Repost",share:"Share",like:"Like"},T=a=>[...a].sort((s,t)=>{const l=s.publishedDate||s.preparedDate||"";return(t.publishedDate||t.preparedDate||"").localeCompare(l)}),e=a=>String(a).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"),v=a=>{if(!a)return"Undated";const s=new Date(a);return Number.isNaN(s.getTime())?a:new Intl.DateTimeFormat("en",{year:"numeric",month:"short",day:"numeric"}).format(s)},A=a=>Array.from(a||"").length,P=a=>{if(!i)return;if(!(Array.isArray(a.posts)?a.posts.length:0)){i.hidden=!0,i.innerHTML="";return}i.hidden=!1,i.innerHTML=`
      <p>This page shows published short-form posts and imported historical activity only. Drafting, approval, and scheduling state remain private.</p>
    `},D=(a,s)=>{const t=a.filter(o=>o.status==="published").length,l=new Set(a.flatMap(o=>(o.platforms||[]).map(y=>y.name))).size,d=a.filter(o=>m(o)==="post").length;p.innerHTML=`
      <article class="social-summary-card reveal">
        <p class="social-summary-label">Published Entries</p>
        <p class="social-summary-value">${t}</p>
      </article>
      <article class="social-summary-card reveal">
        <p class="social-summary-label">Authored Posts</p>
        <p class="social-summary-value">${d}</p>
      </article>
      <article class="social-summary-card reveal">
        <p class="social-summary-label">Channels</p>
        <p class="social-summary-value">${l||0}</p>
      </article>
      <article class="social-summary-card reveal">
        <p class="social-summary-label">Last Updated</p>
        <p class="social-summary-value social-summary-date">${v(s)}</p>
      </article>
    `},b=(a,s)=>{a.forEach(t=>{const l=t===s;t.classList.toggle("btn-primary",l),t.classList.toggle("btn-secondary",!l)})};function m(a){switch(a.contentType){case"historical-repost":return"repost";case"historical-share":return"share";case"historical-like":return"like";default:return"post"}}const w=a=>{const s=c.platform==="all"||(a.platforms||[]).some(l=>l.name.toLowerCase()===c.platform),t=c.kind==="all"||m(a)===c.kind;return s&&t},h=()=>{const a=c.posts.filter(w);n.hidden=a.length!==0,u.innerHTML=a.map(s=>{const t=(s.platforms||[]).filter(r=>c.platform==="all"||r.name.toLowerCase()===c.platform),l=(s.tags||[]).map(r=>`<span class="tag">${e(r)}</span>`).join(""),d=t.map(r=>{const B=r.url?`<a class="social-link" href="${e(r.url)}" target="_blank" rel="noopener noreferrer">Open published post</a>`:"";return`
              <section class="social-copy-panel">
                <div class="social-copy-panel-header">
                  <div>
                    <p class="social-copy-platform">${e(r.name)}</p>
                    <p class="social-copy-status">${e($[r.status]||r.status||"Published")}</p>
                  </div>
                  <p class="social-copy-count">${A(r.copy)} chars</p>
                </div>
                <div class="social-copy-text">${e(r.copy).replace(/\n/g,"<br />")}</div>
                <div class="social-link-row">${B}</div>
              </section>
            `}).join(""),o=s.sourceBlogUrl?`<a class="social-link" href="${e(s.sourceBlogUrl)}">Read source article</a>`:"",y=s.targetPageUrl&&s.ctaType?`<a class="social-link" href="${e(s.targetPageUrl)}">${e(k[s.ctaType]||s.ctaType)}</a>`:"",M=s.contentType==="historical-repost"&&s.sourceAuthor?`<p class="social-card-summary">Repost from ${e(s.sourceAuthor)}.</p>`:s.contentType==="historical-share"?'<p class="social-card-summary">Shared activity from LinkedIn history.</p>':s.contentType==="historical-like"?`<p class="social-card-summary">Liked activity${s.sourceAuthor?` from ${e(s.sourceAuthor)}`:""}.</p>`:"";return`
          <article class="blog-card social-card reveal" data-status="published">
            <div class="blog-card-content">
              <div class="social-card-header">
                <div class="blog-meta">
                  <span class="category">${e(s.pillar||"Published post")}</span>
                  <span class="date">${v(s.publishedDate||s.preparedDate)}</span>
                </div>
                <span class="social-status-badge">Published</span>
              </div>
              <h2 class="social-card-title">${e(s.title)}</h2>
              <p class="social-card-summary">${e(s.summary||"")}</p>
              ${M}
              <div class="blog-tags">
                <span class="tag">${e(L[m(s)]||"Post")}</span>
                ${l}
              </div>
              <div class="social-copy-grid">${d}</div>
              <div class="social-card-footer">
                ${o}
                ${y}
              </div>
            </div>
          </article>
        `}).join("")},E=()=>{g.forEach(a=>{a.addEventListener("click",()=>{c.platform=a.dataset.socialPlatform||"all",b(g,a),h()})}),f.forEach(a=>{a.addEventListener("click",()=>{c.kind=a.dataset.socialKind||"all",b(f,a),h()})})};fetch("../assets/data/social-posts.public.json",{cache:"no-store"}).then(a=>{if(!a.ok)throw new Error(`Unable to load social archive (${a.status})`);return a.json()}).then(a=>{c.posts=T(a.posts||[]),P(a),D(c.posts,a.updatedAt),E(),h()}).catch(a=>{n.hidden=!1,u.innerHTML="",i&&(i.hidden=!0,i.innerHTML=""),p.innerHTML=`
        <article class="social-summary-card reveal">
          <p class="social-summary-label">Archive Status</p>
          <p class="social-summary-value social-summary-date">Unavailable</p>
        </article>
      `,n.innerHTML=`<p>${e(a.message)}</p>`})});
