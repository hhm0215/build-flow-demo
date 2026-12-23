function i(t){const a=new Map;for(const e of t??[])a.set(e.id,{label:e.siteName,archived:!!e.archivedAt});return e=>a.get(e)??{label:`#${e}`,archived:!1}}export{i as b};
