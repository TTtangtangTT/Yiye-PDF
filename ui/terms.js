// One concept per line. The fields after the translation are conservative
// corrections, used only if this English concept appears in the selection.
const glossary = `
research question|研究问题
research design|研究设计
research method|研究方法
research objective|研究目标
research gap|研究空白
literature review|文献综述|文献审查
systematic review|系统综述|系统性综述|系统审查
meta-analysis|荟萃分析|元分析
theoretical framework|理论框架
conceptual framework|概念框架
empirical evidence|实证证据
empirical study|实证研究
case study|案例研究
case-control study|病例对照研究
cohort study|队列研究
longitudinal study|纵向研究
cross-sectional study|横断面研究|横截面研究
observational study|观察性研究
randomized controlled trial|随机对照试验|随机控制试验
experimental design|实验设计
control group|对照组|控制组
treatment group|处理组
experimental group|实验组
independent variable|自变量|独立变量
dependent variable|因变量|依赖变量
confounding factor|混杂因素
confounding variable|混杂变量
causal inference|因果推断|因果推论
causal relationship|因果关系
inclusion criteria|纳入标准
exclusion criteria|排除标准
selection bias|选择偏倚
sampling bias|抽样偏差
measurement error|测量误差
sample size|样本量|样本大小|样本尺寸
sampling strategy|抽样策略
sampling probability|抽样概率
random sample|随机样本
random sampling|随机抽样
stratified sampling|分层抽样
data collection|数据收集
data preprocessing|数据预处理|数据预加工
data quality|数据质量
missing data|缺失数据
raw data|原始数据
data analysis|数据分析
qualitative research|定性研究
quantitative research|定量研究
sensitivity analysis|敏感性分析
uncertainty analysis|不确定性分析
error analysis|误差分析
robustness check|稳健性检验
statistical analysis|统计分析
statistical model|统计模型
statistical inference|统计推断
descriptive statistics|描述性统计
statistical significance|统计显著性|统计意义上的显著性
statistically significant|具有统计学显著性
significance level|显著性水平|显著水平
effect size|效应量|效果大小
statistical power|统计功效
hypothesis|假设
hypothesis test|假设检验|假设测试
null hypothesis|零假设|无效假设
alternative hypothesis|备择假设|替代假设
hypothesis testing|假设检验|假设测试
p-value|p 值
confidence interval|置信区间|信心区间|置信间隔
prediction interval|预测区间
standard deviation|标准差|标准偏差
standard error|标准误
arithmetic mean|算术平均数
weighted average|加权平均值
median|中位数
interquartile range|四分位距
percentile|百分位数
outlier|离群值
probability distribution|概率分布
standard normal distribution|标准正态分布
normal distribution|正态分布|正常分布
Gaussian distribution|高斯分布
binomial distribution|二项分布
Poisson distribution|泊松分布
conditional probability|条件概率
random variable|随机变量
expected value|期望值
prior distribution|先验分布
posterior distribution|后验分布
Bayesian inference|贝叶斯推断
maximum likelihood estimation|极大似然估计|最大似然估计
analysis of variance|方差分析
chi-square test|卡方检验
t-test|t 检验
correlation coefficient|相关系数
Pearson correlation coefficient|皮尔逊相关系数
variance|方差
covariance|协方差
covariance matrix|协方差矩阵
linear regression|线性回归
multiple linear regression|多元线性回归
logistic regression|逻辑回归|物流回归
regression model|回归模型
regression coefficient|回归系数
ordinary least squares|普通最小二乘法
coefficient of determination|决定系数
mean squared error|均方误差|平均平方误差
root mean square error|均方根误差|根均方误差
mean absolute error|平均绝对误差
odds ratio|比值比
relative risk|相对风险
hazard ratio|风险比
time series|时间序列
time series analysis|时间序列分析
principal component analysis|主成分分析|主要成分分析
factor analysis|因子分析
cluster analysis|聚类分析|集群分析
multivariate analysis|多变量分析
multicollinearity|多重共线性
Monte Carlo simulation|蒙特卡罗模拟
peer review|同行评审
reproducibility|可复现性
data availability|数据可用性
conflict of interest|利益冲突
supplementary material|补充材料

artificial intelligence|人工智能
machine learning|机器学习|机器式学习
deep learning|深度学习|深入学习
supervised learning|监督学习|有监督学习
unsupervised learning|无监督学习|非监督学习
semi-supervised learning|半监督学习
self-supervised learning|自监督学习
reinforcement learning|强化学习|加强学习
transfer learning|迁移学习|转移学习
representation learning|表示学习
contrastive learning|对比学习
ensemble learning|集成学习
federated learning|联邦学习
active learning|主动学习
neural network|神经网络|神经网路
artificial neural network|人工神经网络
deep neural network|深度神经网络|深层神经网络
convolutional neural network|卷积神经网络|卷积神经网路
recurrent neural network|循环神经网络
graph neural network|图神经网络
generative adversarial network|生成对抗网络
multilayer perceptron|多层感知机
support vector machine|支持向量机|支撑向量机|支持矢量机
random forest|随机森林
decision tree|决策树
gradient boosting|梯度提升
k-means clustering|K 均值聚类
nearest neighbor|最近邻
computer vision|计算机视觉|电脑视觉
natural language processing|自然语言处理
machine translation|机器翻译
large language model|大语言模型|大型语言模型
language model|语言模型
foundation model|基础模型
generative model|生成模型
diffusion model|扩散模型
vision transformer|视觉 Transformer
attention mechanism|注意力机制|关注机制
self-attention|自注意力|自我注意力
multi-head attention|多头注意力
word embedding|词嵌入
tokenization|词元化
prompt engineering|提示工程
retrieval-augmented generation|检索增强生成
knowledge graph|知识图谱
named entity recognition|命名实体识别
sentiment analysis|情感分析
information retrieval|信息检索
image classification|图像分类
image segmentation|图像分割
semantic segmentation|语义分割|语义分段
instance segmentation|实例分割
object detection|目标检测|物体检测
object tracking|目标跟踪
pattern recognition|模式识别
image recognition|图像识别
image registration|图像配准|图像注册
feature extraction|特征提取
feature selection|特征选择
feature vector|特征向量
feature map|特征图
feature space|特征空间
feature fusion|特征融合
dimensionality reduction|降维|维数约简
data augmentation|数据增强
training set|训练集|训练集合
validation set|验证集|验证集合
test set|测试集|测试集合
training data|训练数据
test data|测试数据
dataset|数据集
class imbalance|类别不平衡
baseline model|基线模型
benchmark dataset|基准数据集
loss function|损失函数|损失功能
cross-entropy|交叉熵
pseudoinverse|伪逆
linear projector|线性投影算子|线性投影仪
affine projector|仿射投影算子|仿射投影仪|叶片投影仪
null-space projector|零空间投影算子|零空间投影仪|零空间 投影仪
objective function|目标函数
activation function|激活函数
learning rate|学习率
batch size|批大小
batch normalization|批归一化
layer normalization|层归一化
gradient descent|梯度下降
stochastic gradient descent|随机梯度下降
backpropagation|反向传播
hyperparameter|超参数
regularization|正则化
overfitting|过拟合|过度拟合
underfitting|欠拟合
fine-tuning|微调
pre-training|预训练
cross-validation|交叉验证
ablation study|消融实验
ablation experiment|消融实验
confusion matrix|混淆矩阵
classification accuracy|分类精度
overall accuracy|总体精度
false positive rate|假阳性率
false negative rate|假阴性率
F1 score|F1 分数
intersection over union|交并比
receiver operating characteristic curve|受试者工作特征曲线
computational complexity|计算复杂度
time complexity|时间复杂度
space complexity|空间复杂度
computational cost|计算成本
parallel computing|并行计算
distributed computing|分布式计算
cloud computing|云计算
edge computing|边缘计算
data structure|数据结构
source code|源代码
open source|开源
linear algebra|线性代数
matrix|矩阵
matrix multiplication|矩阵乘法
eigenvalue|特征值
eigenvector|特征向量
singular value decomposition|奇异值分解
Fourier transform|傅里叶变换
differential equation|微分方程
finite element method|有限元法
mathematical model|数学模型
numerical simulation|数值模拟

remote sensing|遥感|远程感测|远程传感
Earth observation|地球观测
multitemporal satellite imagery|多时相卫星影像|多时间卫星图像|多时相卫星图像|多时段卫星图像
multitemporal imagery|多时相影像|多时相图像
satellite imagery|卫星影像|卫星图像
satellite image|卫星影像|卫星图像
satellite observation|卫星观测
satellite data|卫星数据
remote sensing image|遥感影像|遥感图像
remote sensing data|遥感数据
optical imagery|光学影像
multispectral imagery|多光谱影像|多光谱图像
hyperspectral imagery|高光谱影像|高光谱图像
hyperspectral image|高光谱图像|超光谱图像|超谱图像
super-resolution|超分辨率|超解析度
endmember|端元|终端成员|末端成员|最终成员|端成员
spectral unmixing|光谱解混|光谱不混合
spectral simplex|光谱单纯形|光谱简单x|光谱简单的x
synthetic aperture radar|合成孔径雷达|综合孔径雷达
interferometric synthetic aperture radar|干涉合成孔径雷达
LiDAR|激光雷达
unmanned aerial vehicle|无人机
geographic information system|地理信息系统
global positioning system|全球定位系统
digital elevation model|数字高程模型|数字海拔模型
digital surface model|数字表面模型
point cloud|点云
geospatial data|地理空间数据
spatial resolution|空间分辨率|空间解析度
temporal resolution|时间分辨率|时间解析度
spectral resolution|光谱分辨率
radiometric resolution|辐射分辨率
ground sampling distance|地面采样距离
spectral band|光谱波段
spectral signature|光谱特征
spectral reflectance|光谱反射率
surface reflectance|地表反射率
near infrared|近红外
shortwave infrared|短波红外
thermal infrared|热红外
radiometric calibration|辐射定标|辐射校准
atmospheric correction|大气校正
geometric correction|几何校正
cloud mask|云掩膜
water mask|水体掩膜|水掩膜
ground control point|地面控制点
control point|控制点
registration error|配准误差
image fusion|影像融合
data fusion|数据融合
change detection|变化检测|变更检测|变化探测
land cover|土地覆盖|土地覆被|地表覆盖
land use|土地利用|土地使用
land cover change|土地覆盖变化|土地覆被变化|土地覆盖的变化
land use change|土地利用变化|土地使用变化
land cover classification|土地覆盖分类
land surface temperature|地表温度
normalized difference vegetation index|归一化植被指数|归一化差异植被指数
normalized difference water index|归一化水体指数
enhanced vegetation index|增强型植被指数
vegetation index|植被指数
leaf area index|叶面积指数
ground truth|地面真值|地面实况
field measurement|实地测量
spatial distribution|空间分布
spatial heterogeneity|空间异质性
spatial autocorrelation|空间自相关
spatiotemporal variation|时空变化
spatial analysis|空间分析
spatial interpolation|空间插值
study area|研究区|研究区域
region of interest|感兴趣区域|兴趣区域
coordinate reference system|坐标参考系
map projection|地图投影
sampling stratum|抽样层
river floodplains|河流泛滥平原|河流洪泛平原|河流洪泛区
floodplain|泛滥平原|洪泛平原
river basin|流域
riverbank|河岸
bank erosion|河岸侵蚀
river discharge|河流流量
water level|水位|水的水平
water body|水体
surface water|地表水|地面水
open water|开阔水面
flood extent|洪水淹没范围
flood risk|洪水风险
seasonal variation|季节性变化|季节变化
seasonality|季节性
hydrological cycle|水文循环
groundwater|地下水
groundwater recharge|地下水补给
water quality|水质
soil moisture|土壤水分|土壤湿度
soil erosion|土壤侵蚀
evapotranspiration|蒸散发
precipitation intensity|降水强度
surface runoff|地表径流
sea level rise|海平面上升
coastal erosion|海岸侵蚀
urban expansion|城市扩张
urban heat island|城市热岛
impervious surface|不透水面
urbanization|城市化
climate change|气候变化
climate variability|气候变率
climate model|气候模型
global warming|全球变暖
extreme weather event|极端天气事件
heat wave|热浪
greenhouse gas|温室气体
greenhouse gas emission|温室气体排放
carbon dioxide|二氧化碳
carbon emission|碳排放
carbon footprint|碳足迹
carbon neutrality|碳中和
carbon sequestration|碳封存
carbon sink|碳汇
carbon cycle|碳循环
carbon storage|碳储量
nitrogen cycle|氮循环
air pollution|空气污染
air quality|空气质量
particulate matter|颗粒物
aerosol optical depth|气溶胶光学厚度
renewable energy|可再生能源
energy efficiency|能源效率
solar radiation|太阳辐射
sustainable development|可持续发展
environmental impact assessment|环境影响评价
environmental monitoring|环境监测
biodiversity|生物多样性
ecosystem service|生态系统服务
ecosystem|生态系统
habitat fragmentation|生境破碎化
habitat loss|生境丧失
species richness|物种丰富度
species diversity|物种多样性
ecological restoration|生态修复
vegetation cover|植被覆盖
forest cover|森林覆盖
deforestation|森林砍伐
aboveground biomass|地上生物量
net primary productivity|净初级生产力
gross primary productivity|总初级生产力
food security|粮食安全
crop yield|作物产量
wetland|湿地
permafrost|多年冻土
glacier retreat|冰川退缩
solar cell|太阳能电池
incident light|入射光|事件光
surface treatment|表面处理
independent sample|独立样本
natural hazard|自然灾害
disaster risk reduction|减少灾害风险
`;

const normalize = s => String(s ?? '').normalize('NFKC').toLowerCase()
  .replace(/\u00ad/g, '').replace(/[\s\u2010-\u2014-]+/g, ' ').trim();
const alternatives = new Map([
  ['multitemporal satellite imagery', ['multi temporal satellite imagery']],
  ['multitemporal imagery', ['multi temporal imagery']],
  ['river floodplains', ['river floodplain']],
  ['data preprocessing', ['data pre processing']],
  ['dataset', ['data set', 'data sets']],
  ['pre training', ['pretraining']],
  ['fine tuning', ['finetuning']],
  ['backpropagation', ['back propagation']],
  ['randomized controlled trial', ['randomised controlled trial', 'randomised controlled trials']],
  ['nearest neighbor', ['nearest neighbour', 'nearest neighbours']],
  ['analysis of variance', ['analyses of variance']],
  ['root mean square error', ['root mean squared error', 'root mean squared errors']],
  ['mean squared error', ['mean square error', 'mean square errors']],
  ['time series analysis', ['time series analyses']],
  ['normalized difference vegetation index', ['normalised difference vegetation index']],
  ['normalized difference water index', ['normalised difference water index']],
  ['sampling stratum', ['sampling strata']],
  ['inclusion criteria', ['inclusion criterion']],
  ['exclusion criteria', ['exclusion criterion']],
  ['ordinary least squares', ['ordinary least squares method']],
  ['k means clustering', ['k means cluster analysis']],
]);

function spellings(key) {
  const forms = new Set([key, ...(alternatives.get(key) || [])]);
  // "Land cover changes" may be a clause. Avoid treating the verb as part
  // of a noun phrase when scanning prose.
  if (key === 'land cover change' || key === 'land use change') return [key];
  if (/(analysis|hypothesis)$/.test(key)) forms.add(key.slice(0, -2) + 'es');
  else if (/\b(matrix|index)$/.test(key)) {
    forms.add(key.slice(0, -2) + 'ices');
    forms.add(key + 'es');
  } else if (/[^aeiou]y$/.test(key)) forms.add(key.slice(0, -1) + 'ies');
  else if (/(?:x|sh|ch|ss|bias|gas)$/.test(key)) forms.add(key + 'es');
  else if (/[a-z]$/.test(key) && !/(?:s|data|criteria|stratum)$/.test(key)) forms.add(key + 's');
  return [...forms];
}

const index = new Map();
const standard = glossary.trim().split(/\n+/).map(row => {
  const [en, zh, ...aliases] = row.split('|');
  const forms = spellings(normalize(en));
  const entry = { en, zh, custom: false, forms, aliases };
  for (const form of forms) index.set(form, entry);
  return entry;
});

function overrides(custom) {
  const result = [];
  for (const [en, zh] of Object.entries(custom || {})) {
    const key = normalize(en);
    if (!/[a-z]/.test(key) || typeof zh !== 'string' || !zh.trim()) continue;
    const base = index.get(key);
    result.push({
      en: en.trim(), zh: zh.trim(), custom: true,
      forms: base ? base.forms : spellings(key),
      aliases: base ? [base.zh, ...base.aliases] : []
    });
  }
  return result;
}

function visible({ en, zh, custom }) {
  return { en, zh, custom };
}

// Match whole English words even next to Chinese text. A custom entry always
// takes precedence, then the longest phrase, then the earliest position.
const word = c => Boolean(c && /[\p{Script=Latin}\p{M}0-9_]/u.test(c));
function selected(text, custom) {
  const s = normalize(text);
  if (!s) return [];
  const hits = [];
  for (const entry of [...overrides(custom), ...standard]) {
    for (const form of entry.forms) {
      let i = s.indexOf(form);
      while (i !== -1) {
        const end = i + form.length;
        if (!word(s[i-1]) && !word(s[end])) hits.push({ i, end, entry, length: form.length });
        i = s.indexOf(form, end);
      }
    }
  }
  hits.sort((a,b) => b.entry.custom - a.entry.custom || b.length - a.length || a.i - b.i);
  const used = new Uint8Array(s.length);
  const kept = [];
  for (const hit of hits) {
    if (used.subarray(hit.i, hit.end).includes(1)) continue;
    used.fill(1, hit.i, hit.end);
    kept.push(hit);
  }
  return [...new Set(kept.sort((a,b) => a.i - b.i).map(h => h.entry))];
}

export function matches(text, custom = {}) {
  return selected(text, custom).map(visible);
}
export function reverseLookup(text, custom = {}) {
  const key = text.trim();
  const hit = overrides(custom).find(t => t.zh===key) || standard.find(t => t.zh===key);
  return hit ? visible(hit) : null;
}

export function lookup(text, custom = {}) {
  const key = normalize(text).replace(/^[\s"'“‘(\[（]+|[\s"'”’)\]）.,;:!?。！？、]+$/g, '');
  const entry = overrides(custom).find(e => e.forms.includes(key)) || index.get(key);
  return entry ? visible(entry) : null;
}

const escapeRegex = s => s.replace(/[.*+?^$()|{}[\]\\]/g, '\\$&');
export function refine(text, translation, custom = {}) {
  const output = String(translation ?? '');
  const changes = new Map();
  for (const { en, zh, custom: preferred, forms, aliases } of selected(text, custom)) {
    // Preserve abbreviations, symbols and numbers. Avoid altering a Chinese
    // fragment when several concepts in this selection could have produced it.
    const spellings = !preferred && /^[A-Z\d]+$/.test(en) ? [] : forms;
    for (const from of [...aliases, ...spellings]) {
      if (from === zh || !/[a-z\u3400-\u9fff]/i.test(from)) continue;
      const conflict = changes.has(from) && changes.get(from) !== zh;
      changes.set(from, conflict ? null : zh);
    }
  }
  if (!changes.size) return output;
  const pattern = [...changes.keys()].sort((a,b) => b.length - a.length)
    .map(k => escapeRegex(k).replaceAll(' ', '[\\s\\u2010-\\u2014-]+')).join('|');
  return output.replace(new RegExp(pattern, 'giu'), (raw, at) => {
    const target = changes.get(normalize(raw));
    if (!target) return raw;
    const end = at + raw.length;
    if (/[a-z]/i.test(raw)) {
      if (word(output[at-1]) || word(output[end])) return raw;
      // Do not erase an English gloss following a Chinese term.
      if (/[(（]\s*$/.test(output.slice(0,at)) && /^\s*[)）]/.test(output.slice(end))) return raw;
      if (output.slice(0, at).trimEnd().endsWith(target)) return raw;
    }
    // Never expand a term that already has the requested wording.
    const start = target.indexOf(raw);
    if (start >= 0 && at >= start && output.startsWith(target, at - start)) return raw;
    return target;
  });
}

