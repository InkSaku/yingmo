for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,740,true],[900,810,false],[1150,820,false]]){
 for(const colorScheme of ['light','dark']){
 const shot={w,h,mobile,colorScheme,reducedMotion:'reduce',dpr:2}
 await emulate(shot,send)
 await navigate(plan.url,send,evaluate)
 await settle(evaluate)
 const sz=await evaluate('[innerWidth,document.documentElement.scrollWidth,document.body.scrollWidth,document.querySelector("header").scrollWidth]')
 console.log(w,colorScheme,sz)
 if(sz.some(n=>n>w))throw Error('overflow')
 await screenshot('read-'+w+colorScheme)
 if(w===1440||w===390){await evaluate("el('edit').click()");await screenshot('write-'+w+colorScheme)}
 }
}
