export const validateRequest = (schema) => (req, res, next) => { 
    void schema; return next();
     /* TODO: validate body/query/params with Zod. */ };
