export function mount(scope) {
    const section=scope.body.querySelector('[data-room-assembly]');
    if (!section) return;
    const workspace=section.querySelector('.cabin-workspace');
    const steps=[...section.querySelectorAll('[data-room-step]')];
    const narrow=matchMedia('(max-width: 740px)');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const select=index=>{
        workspace.dataset.assemblyStage=String(index);
        steps.forEach((step,i)=>step.classList.toggle('is-active',i===index));
    };
    let frame=0;
    function update(){
        frame=0;
        if(!section.classList.contains('is-assembled'))return;
        let active=0;
        for (const [index,step] of steps.entries()){
            if(step.getBoundingClientRect().top<innerHeight*.61)active=index;
        }
        select(active);
    }
    function layout(){
        const animated=!narrow.matches&&!reduced.matches&&!new URLSearchParams(location.search).has('reduced-motion');
        section.classList.toggle('is-assembled',animated);
        workspace.classList.toggle('is-interactive',animated);
        select(animated?0:3);
        update();
    }
    scope.listen(window,'scroll',()=>{
        if(!frame)frame=scope.env.requestAnimationFrame(update);
    },{passive:true});
    scope.listen(narrow,'change',layout);
    scope.listen(reduced,'change',layout);
    layout();
}
