// Translation alternatives are evidence only if the corresponding English
// words actually occur in the aligned source sentence. Rows are deliberately
// local to the reader's research vocabulary; an optional larger dictionary
// is queried lazily by Chinese key, never scanned on every selection.
const rows = `
传感器,感测器,传感装置,感应器,探测器|sensor|detector
遥感器|remote sensor|sensor
采样,取样,抽样,采集样本|sample|sampling
样本,样品,样例|sample|example
采样点,样本点|sampling point|sample point
观测,观测值,观测数据,观测结果,观察,观察值,观察结果|observation|observe|observed
观测到,观测到的,观察到,观察到的|observed|observe
提议,提出,提出了,建议|propose|suggest|present|introduce
提出的,所提,所提出的,所提出,提议的|proposed|presented
重建,重构,重建过程,重建结果,复原|reconstruction|reconstruct|recovery|recover
重建的,重构的|reconstructed
图像重建,影像重建|image reconstruction|reconstruct images
光谱重建,谱重建|spectral reconstruction|spectrum reconstruction
学习,学到,学习到,习得|learn|learning|learned|learnt
学到的,学习到的,学习得到的,所学,所学习的,已学习的,学习的,习得的,学得的|learned|learnt
学到的光谱特征,学习到的光谱特征,学习得到的光谱特征,所学光谱特征,已学习的光谱特征,学习的光谱特征,所学习的光谱特征,学得的光谱特征|learned spectral features|learnt spectral features
光谱,谱,波谱|spectral|spectrum|spectra
光谱特征,波谱特征,谱特征|spectral feature|spectral signature
光谱响应,谱响应,波谱响应|spectral response
光谱响应函数|spectral response function
特征,特性,特点|feature|characteristic|property
连续地,连续不断地,不断地,持续地,不断,持续不断,持续,连续,连续性|continuously|continuous|continuity|persistently|persistent
坐标,坐标点,座标,坐标系|coordinate|coordinate system
响应,反应,响应值,响应结果|response|respond|reaction
循环,递归,循环式,循环的,递归的,经常性,反复,反复的,周期性|recurrent|recursive|recurring|periodic
循环神经网络|recurrent neural network
邻域,邻近区域,邻近地区,附近区域,邻近,邻里,邻区,近邻,街区,邻居|neighborhood|neighbourhood|neighbor|neighbour|nearby|adjacent
局部邻域|local neighborhood|local neighbourhood
拟合,适合,匹配,适应,契合,贴合|fit|match|fitting|adapt
度量,测量,量测,测得,实测,测定,测量值|measure|measured|measurement|metric
测得的,测量的,实测的,测量得到的,测量所得的,所测得的,被测量,被测|measured
解释,解释了,说明,阐释,解释为,得到解释,解释的,说明了|explain|explanation|interpret|illustrate|describe|show
不同,不同的,各异,差异,有别于|different|varying|distinct|difference|differ|various
相同,相同的,同样,同一|same|identical
相似,类似,相近|similar|comparable
类似于,与之相似|similar to|resemble
相似性|similarity
区别,区分,辨别|distinction|distinguish|differentiate
高光谱|hyperspectral|hsi
多光谱|multispectral|msi
全色|panchromatic
光学|optical
光,光线|light
成像|imaging
图像,影像,图片|image|imagery|picture
高光谱图像,高光谱影像|hyperspectral image|hyperspectral imagery|hsi
多光谱图像,多光谱影像|multispectral image|multispectral imagery|msi
图像融合,影像融合|image fusion
超分辨率,超分辨|super resolution
高分辨率|high resolution
低分辨率|low resolution
分辨率,解析度|resolution
空间,空间的|spatial|space
空间分辨率|spatial resolution|spatial and spectral resolutions
光谱分辨率|spectral resolution
红外,红外线|infrared
近红外|near infrared
降水量,降水|precipitation|rainfall
衰减,衰退|decay|attenuate|attenuation|damping|deteriorate
吸收|absorption|absorb
快速,迅速,快速地,迅速地|rapid|rapidly|quickly|fast
损坏,破坏,损伤,损害|damage|destroy|impair
不确定性|uncertainty
概率|probability
斜率|slope
推导,导出|derive|derivation
汇聚|converge|convergence|aggregate|pooling
抽取,提取|extract|extraction
增强,增强了|enhance|enhancement|strengthen|augment|increase
近似,大约,近似地|approximate|approximately|approximation|about
演化,演变|evolution|evolve
线性演化,线性演变|linear evolution
受启发,启发,启发的,启发式|inspired|inspire|heuristic
近似线性,近似线性的|approximately linear|near linear
重构误差,重建误差|reconstruction error
线性映射|linear mapping|linear map
粗粒度,粗糙,粗略,粗|coarse|coarse grained|rough
细粒度,精细|fine grained|fine
网格,格网|grid|lattice
单个,各个,单独,个别,个体,独立的|individual|individually|single|separate|independent
逐渐,逐步,逐步地|progressively|gradually|progressive
更大,增大,增大的,变大,扩大|larger|bigger|greater|increase|grow|expand
逐渐增大,逐渐增大的|progressively larger|gradually increasing
细化,细化了,精化,优化估计,精炼|refine|refinement
更新,更新后,更新后的,更新的|update|updated|updating
因子,因素,因数|factor
强|strong
更强|stronger
最强,最强的|strongest
基线|baseline
四倍,四倍的|fourfold|four fold
上采样,升采样|upsampling|up sampling|upsample
下采样,降采样|downsampling|down sampling|downsample
代码,源码|code|source code
卷积核|kernel|convolution kernel
表示学习|representation learning
泛化,泛化能力|generalization|generalize|generalisation
预测值,预测结果|prediction|predicted value
特征提取|feature extraction
观测值,观测量|observation|measurement
时空|spatiotemporal|spatio temporal
时间,时序|time|temporal
时间序列|time series
波段,频带,谱段|band
波长|wavelength
频率|frequency
范围,区间|range|interval|extent
宽度|width
带宽|bandwidth
通道|channel
尺度,规模,比例尺|scale
像素,像元|pixel
亚像素,亚像元|subpixel|sub pixel
信号|signal
噪声,噪音|noise
信噪比|signal to noise ratio|snr
峰值|peak
峰值信噪比|peak signal to noise ratio|psnr
干扰|interference|disturbance
反射率|reflectance
辐射|radiation|radiometric
颜色,彩色|color|colour
纹理|texture
细节|detail
场景,情景|scene|scenario
退化,降质|degradation|degrade
模糊|blur|blurry|fuzzy
模糊核|blur kernel|blurring kernel
卷积|convolution|convolutional
插值|interpolation|interpolate
融合|fusion|fuse|merge
合并|merge|combine|fuse|fusion
稀疏|sparse|sparsity
稠密,密集|dense
压缩|compression|compress
编码|encode|encoding|coding
解码|decode|decoding
隐式,隐含的|implicit
显式,明确的|explicit
表示,表征,表达|representation|represent|express|denote|indicate
隐式神经表示|implicit neural representation
潜在,潜在的|latent|potential
查询|query
映射|mapping|map
相对|relative
绝对|absolute
位置,地点|position|location|site
区域,地区,面积|region|area|zone
局部,本地,局地|local
全局,全球|global
周围,周边|surrounding|surround
邻接,相邻|adjacent|neighboring|neighbouring
窗口|window
距离|distance
权重|weight
加权|weighted
注意力,注意|attention
网络|network
神经|neural
神经网络|neural network
深度,深层|deep|depth
层|layer
隐藏,隐藏的,隐层|hidden|hide
模型,建模|model|modeling|modelling
方法,办法,方式|method|approach|technique|way
技术|technique|technology
算法|algorithm
框架|framework
架构,体系结构|architecture
结构|structure|structural
模块|module|block
机制|mechanism
系统|system
设计|design
过程,进程|process|procedure
步骤|step
策略|strategy
任务|task
问题|problem|question|issue
挑战|challenge
解决,求解|solve|address|resolve
解决方案,解|solution
目标|target|objective|goal|object
对象,物体|object
目标函数|objective function
优化|optimization|optimise|optimize
估计,估算|estimate|estimation
近似|approximate|approximation
约束|constraint|constrain
先验|prior
分布|distribution|distribute
损失,损耗|loss
误差,错误|error
函数,功能|function
变量|variable
参数|parameter
矩阵|matrix|matrices
向量|vector
张量|tensor
维度,维数|dimension
线性|linear
非线性|nonlinear|non linear
关系|relationship|relation
相关,关联|related|correlation|correlate|association
独立|independent|independently
依赖|depend|dependence|dependency|rely
假设|assume|assumption|hypothesis|hypotheses
理论|theory|theoretical
性质,属性|property|attribute
值,数值|value
数量,数目|number|quantity|amount
变化,改变,变化的|change|variation|vary|shift|transition
变化检测|change detection
检测,探测|detect|detection
分类|classification|classify
识别|recognition|recognize|identify
预测|prediction|predict|forecast
数据|data
数据集|dataset|data set
训练|training|train
验证|validation|validate|verification|verify
测试,检验|test|testing
输入|input
输出|output
示例,实例,例子|example|instance
例如|for example|for instance|e g
模拟,仿真|simulation|simulate
比较,对比|compare|comparison|contrast
评估,评价|evaluate|evaluation|assess|assessment
基准|benchmark|baseline
准确率,准确性,精度|accuracy|precision
精确,准确|accurate|precise|accurately|precisely
得分,分数|score
平均,平均值|average|mean
增益|gain
有效性|effectiveness|validity
有效,有效地|effective|effectively|efficient|efficiently|valid
效率|efficiency
性能,表现|performance|perform
显著,显著地|significant|significantly|substantial|substantially
提高,提升,改进,改善|improve|increase|enhance|improvement|enhancement
优于,超过|outperform|surpass|exceed|better than
结果|result|outcome|finding
实验|experiment|experimental
实验结果|experimental result|experiment result
分析|analysis|analyse|analyze
研究,研究了|study|research|investigate|examine
研究人员,研究者|researcher
论文,文章|paper|article
本文,本研究|this paper|this work|this study|we
我们|we|us
我们的|our
他们,它们|they|them
他们的,它们的|their
数据源,来源|source
设备|device|equipment
仪器|instrument
卫星|satellite
卫星影像,卫星图像|satellite imagery|satellite image
多时相|multitemporal|multi temporal
遥感|remote sensing
土地,陆地|land
地表|surface|land surface
覆盖|cover|coverage
土地覆盖,土地覆被|land cover
河流,河|river
泛滥平原,洪泛平原|floodplain
水|water
水位|water level
季节性,季节性的|seasonal|seasonality
波动|variation|fluctuation
淹水,洪水,水灾|flooding|flood|inundation
短期,暂时,临时|temporary|short term
持久,持续性,持续性的,长期|persistent|lasting|long term
难以,模糊了|obscure|difficult|hard
河岸|riverbank|bank
侵蚀|erosion|erode
降雨|rainfall|rain
农田|field|farmland
边界|boundary|border
位移|displacement|shift
阶段|stage|phase
周期|cycle|period
年度,年内|annual
示意图,图示|diagram|schematic
示例图|schematic example
地图|map
证据|evidence
随时间,随着时间|over time
记录,记录了|record|provide a record
简要介绍,概述|outline|summarize
描述,介绍|describe|present|introduce
表明,显示,展示|show|indicate|demonstrate|reveal
发现|find|discovery
确认|confirm|identify
揭示|reveal
选择|select|selection|choose
利用,使用,采用,运用|use|utilize|utilise|employ|adopt|leverage|using
获取,获得,得到|obtain|acquire|get|achieve|capture
提供|provide|offer
生成,产生|generate|produce|generation
给定,给出|given|give
提供了|provide|offer
构建,建立|construct|build|establish|construction
包含,包括|contain|include|consist of
考虑|consider|take into account
整合|integrate|integration
结合,组合|combine|combination|integrate
计算|compute|calculate|computation|calculation|computational
确定|determine|identify|establish
捕获,捕捉|capture
提取|extract|extraction
分离|separate|separation
恢复|recover|restore|recovery|restoration
保留,保持|retain|preserve|maintain|keep
支持|support
允许|allow|permit
能够,可以|can|enable|able to
可能|may|can|might|possible|potentially
需要|need|require
有助于,帮助|help|contribute to
实现,达到|achieve|implement|realize|reach|enable
完成|complete|accomplish
执行,进行|perform|conduct|carry out
引入|introduce|introduction
扩展|extend|expand|extension
应用|apply|application
减少,降低|reduce|decrease|lower
增加|increase|add
限制,局限性|limit|limitation|restrict
影响|affect|effect|impact|influence
导致|lead to|cause|result in
基于|based on|based
通过|through|via|by
之间|between|among
由于|due to|because of|because
为了|in order to|to
分别|respectively
然而,但是,不过|however|but|nevertheless
因此,因而|therefore|thus|hence
此外,另外|moreover|furthermore|in addition|additionally
同时|simultaneously|meanwhile|at the same time
首先|first|firstly
其次|second|secondly
然后,随后,接着|then|subsequently|next
最后|finally|lastly
通常|usually|generally|typically|often
广泛|widely|extensively
主要,主要的|main|mainly|primary|major
重要|important|significant
关键|key|critical|essential
简单|simple
复杂|complex|complicated
常见,共同|common
多个,多种|multiple|several|various
所有,全部|all|entire
每个,每一|each|every
任意|arbitrary|any
额外,附加|additional|extra
传统|traditional|conventional
原始|original|raw
真实,实际|real|actual|true
现有,已有|existing|current|previous
新的,新|new|novel
高,较高|high|higher
低,较低|low|lower
大,较大|large|larger
小,较小|small|smaller
`;

const builtIn=new Map();
for(const line of rows.trim().split('\n')){
  const [labels,...sources]=line.split('|');
  for(const label of labels.split(',')) builtIn.set(label,sources);
}

const irregular={
  fit:['fitted','fitting'],learn:['learnt'],find:['found'],show:['shown'],
  build:['built'],grow:['grew','grown'],do:['did','done'],make:['made'],
  give:['gave','given'],get:['got','gotten'],take:['took','taken'],choose:['chose','chosen'],
  keep:['kept'],lead:['led'],obtain:['obtained'],model:['modelling','modelled'],
  vary:['varied','varying'],control:['controlled','controlling'],analysis:['analyses'],
  index:['indices'],matrix:['matrices'],spectrum:['spectra'],datum:['data']
};
function inflections(w) {
  const forms=new Set([w]);
  if(w.length<3 || !/^[a-z]+$/.test(w)) return forms;
  for(const v of Object.hasOwn(irregular,w)?irregular[w]:[]) forms.add(v);
  if(/[^aeiou]y$/.test(w)){
    forms.add(w.slice(0,-1)+'ies');
    forms.add(w.slice(0,-1)+'ied');
  } else forms.add(w+(/(?:sh|ch|x|ss|z)$/.test(w)?'es':'s'));
  forms.add(w+(w.endsWith('e')?'d':'ed'));
  forms.add(w.replace(/([^e])e$/,'$1')+'ing');
  if(/(?:map|plan|stop|step|prefer|refer|occur|run|begin)$/.test(w)){
    forms.add(w+w.at(-1)+'ed'); forms.add(w+w.at(-1)+'ing');
  }
  return forms;
}

const tokens = s=>[...s.matchAll(/[a-z0-9]+/gi)].map(m=>({
  word:m[0].toLowerCase(),start:m.index,end:m.index+m[0].length
}));
const linkWord=/^(?:a|an|the|and|or|in|to|on|of|as|at|for|by|from|with|is|are|be|been|were|was|that|which|can|have|has|had|into|its|via|using)$/;
const glue=/^[的地得了过着所被与及和或并将在由对为于中从把以、\s]$/;
const unique = list=>[...new Map(list.map(p=>[p.lo+':'+p.hi,p])).values()];

// Compose adjacent word/phrase matches in either order (e.g. 传感器的响应
// can be "sensor responses" or "responses of the sensors"). Do not jump
// over another content word, sentence break or unrelated clause.
function join(a,b,tokens,src) {
  if (!a) return b;
  if (a.lo>b.lo) [a,b]=[b,a];
  if (a.hi>b.lo || b.lo-a.hi>3) return null;
  for(let i=a.hi;i<b.lo;i++) if(!linkWord.test(tokens[i].word)) return null;
  if(/[.!?;:,，]/.test(src.slice(tokens[a.hi-1].end,tokens[b.lo].start))) return null;
  return {lo:a.lo,hi:b.hi};
}

// Local evidence for reordered clauses. Use only explicit, unambiguous
// entries, never a phrase synthesized from several possible translations.
export function clauseWords(zh,source,target,findWord) {
  const hints=[];
  for(let i=target.start;i<target.end;i++){
    if(!/[\u3400-\u9fff]/.test(zh[i]))continue;
    for(let j=Math.min(target.end,i+12);j>i+1;j--){
      const label=zh.slice(i,j);
      if(!builtIn.has(label))continue;
      const hit=findWord(i,j,source,target,true);
      if(!hit)continue;
      const next=zh.indexOf(label,i+1);
      if(zh.indexOf(label,target.start)===i && (next<0||next>=target.end))
        hints.push({a:[hit],b:[{start:i,end:j}],weight:2});
      i=j-1;
      break;
    }
  }
  return hints;
}

export function wordFinder(en,zh,terms,dictionary) {
  const glossary=new Map();
  for(const {en:e,zh:z,custom} of terms) {
    if(!e||!z) continue;
    if(custom||!glossary.has(z)) glossary.set(z,[e]);
    else glossary.get(z).push(e);
  }
  const saved=new Map();
  return function locate(start,end,source,target,uniqueOnly=false) {
    const text=zh.slice(start,end);
    if(!text||text.length>100||!/[\p{Script=Han}]/u.test(text)) return null;
    const src=en.slice(source.start,source.end);
    const key=source.start+':'+source.end;
    if(!saved.has(key)) saved.set(key,{ts:tokens(src),cache:new Map()});
    const {ts,cache}=saved.get(key);
    if (!ts.length) return null;
    function lookup(label) {
      if(cache.has(label)) return cache.get(label);
      const ext=dictionary&&Object.hasOwn(dictionary,label)?dictionary[label]:null;
      const groups=[glossary.get(label),builtIn.get(label),Array.isArray(ext)?ext:typeof ext==='string'?[ext]:null];
      if(/^[A-Za-z0-9]+$/.test(label)) groups.unshift([label]);
      for(const candidates of groups){
        if(!candidates)continue;
        const hits=[];
        for(const raw of candidates){
          if(typeof raw!=='string'||raw.length>130) continue;
          const words=tokens(raw).map(t=>inflections(t.word));
          if(!words.length)continue;
          for(let i=0;i+words.length<=ts.length;i++){
            if(!words[0].has(ts[i].word))continue;
            if(!words.every((variants,k)=>variants.has(ts[i+k].word)))continue;
            const hi=i+words.length;
            if(/[!?;:,，]/.test(src.slice(ts[i].start,ts[hi-1].end)))continue;
            hits.push({lo:i,hi});
          }
        }
        if(hits.length){const dedup=unique(hits);cache.set(label,dedup);return dedup;}
      }
      cache.set(label,[]);return [];
    }
    const range=p=>({start:source.start+ts[p.lo].start,end:source.start+ts[p.hi-1].end,kind:'term'});
    function choose(options) {
      const sorted=unique(options).sort((a,b)=>a.lo-b.lo||b.hi-a.hi);
      if(!sorted.length)return null;
      // Prefer the full phrase over a lexical variant inside the same phrase.
      const hits=sorted.filter((h,i)=>!sorted.slice(0,i).some(q=>q.lo<=h.lo&&q.hi>=h.hi));
      if(hits.length===1)return range(hits[0]);
      const positions=[];
      for(let j=target.start;(j=zh.indexOf(text,j))>=0 && j+text.length<=target.end;j+=text.length) positions.push(j);
      if(positions.length===hits.length&&positions.includes(start)) return range(hits[positions.indexOf(start)]);
      return null;
    }
    const direct=lookup(text);
    if(uniqueOnly)return direct.length===1?range(direct[0]):null;
    if(direct.length)return choose(direct);
    // All content characters must be accounted for. Only grammatical particles
    // may disappear, never an unknown word at either edge of a selection.
    // Parse in both directions so that a modifier can attach before its
    // noun crosses a preposition, as in "seasonal variations in water level".
    function compose(backwards){
      const n=text.length,states=Array.from({length:n+1},()=>[]);
      states[0]=[null];
      for(let i=0;i<n;i++){
        if(!states[i].length)continue;
        const front=states[i].length>1?unique(states[i].filter(Boolean)).slice(0,40):states[i];
        if(glue.test(text[backwards?n-1-i:i])) states[i+1].push(...front);
        for(let j=Math.min(n,i+14);j>i;j--){
          const label=backwards?text.slice(n-j,n-i):text.slice(i,j);
          if(label.length===1&&glue.test(label)) continue;
          const hits=lookup(label);
          if(!hits.length)continue;
          for(const a of front)for(const b of hits.slice(0,80)){
            const next=join(a,b,ts,src);
            if(next)states[j].push(next);
          }
        }
      }
      return choose(states[n].filter(Boolean));
    }
    return compose(false)||compose(true);
  };
}
